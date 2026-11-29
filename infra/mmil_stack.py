"""MMIL demo stack: one Fargate task (web + API + worker) behind an IP-restricted ALB.

Design notes
- Reuses the existing Launchpad VPC and subnets; creates no VPC, NAT, RDS, Cognito or CloudFront.
- Data (SQLite database and uploaded documents) lives on an encrypted EFS volume, so it survives
  task restarts. The shared Launchpad PostgreSQL database is not touched.
- One task only, and deployments stop the old task before starting the new one, so two writers
  never use the SQLite file at the same time.
- The Azure OpenAI key is passed as a NoEcho CloudFormation parameter and stored in Secrets
  Manager; it never appears in the template, image or logs.
"""

from __future__ import annotations

from pathlib import Path

from aws_cdk import (
    CfnOutput,
    CfnParameter,
    Duration,
    RemovalPolicy,
    SecretValue,
    Stack,
)
from aws_cdk import aws_ec2 as ec2
from aws_cdk import aws_ecr_assets as ecr_assets
from aws_cdk import aws_ecs as ecs
from aws_cdk import aws_efs as efs
from aws_cdk import aws_elasticloadbalancingv2 as elbv2
from aws_cdk import aws_logs as logs
from aws_cdk import aws_secretsmanager as secretsmanager
from constructs import Construct

REPO_ROOT = str(Path(__file__).resolve().parents[1])
APP_UID = "10001"  # matches the appuser created in infra/api.Dockerfile


class MmilStack(Stack):
    def __init__(
        self,
        scope: Construct,
        construct_id: str,
        *,
        stage: str,
        vpc_id: str,
        public_subnet_ids: list[str],
        private_subnet_ids: list[str],
        allowed_cidrs: list[str],
        model_id: str,
        model_endpoint: str,
        model_api_version: str,
        restart_token: str | None = None,
        **kwargs,
    ) -> None:
        super().__init__(scope, construct_id, **kwargs)

        # Uses the CDK lookup role, so the deploying user needs no EC2 describe permission.
        vpc = ec2.Vpc.from_lookup(self, "Vpc", vpc_id=vpc_id)
        public_subnets = ec2.SubnetSelection(
            subnet_type=ec2.SubnetType.PUBLIC,
            subnet_filters=[ec2.SubnetFilter.by_ids(public_subnet_ids)],
        )
        private_subnets = ec2.SubnetSelection(
            subnet_type=ec2.SubnetType.PRIVATE_WITH_EGRESS,
            subnet_filters=[ec2.SubnetFilter.by_ids(private_subnet_ids)],
        )

        # --- Secret ----------------------------------------------------------------------------
        model_key = CfnParameter(
            self,
            "ModelApiKey",
            type="String",
            no_echo=True,
            min_length=1,
            description="Azure OpenAI API key for document extraction",
        )
        model_secret = secretsmanager.Secret(
            self,
            "ModelApiKeySecret",
            description="MMIL Azure OpenAI API key",
            secret_string_value=SecretValue.cfn_parameter(model_key),
        )

        # Password for the login page in front of the whole site (checked by nginx).
        auth_password = CfnParameter(
            self,
            "AuthPassword",
            type="String",
            no_echo=True,
            min_length=12,
            allowed_pattern="[A-Za-z0-9._-]+",
            constraint_description="12+ characters: letters, digits, dot, underscore or hyphen.",
            description="Site password for the login page",
        )
        auth_secret = secretsmanager.Secret(
            self,
            "SitePasswordSecret",
            description="MMIL demo site password",
            secret_string_value=SecretValue.cfn_parameter(auth_password),
        )

        # --- Storage ---------------------------------------------------------------------------
        file_system = efs.FileSystem(
            self,
            "Data",
            vpc=vpc,
            vpc_subnets=private_subnets,
            encrypted=True,
            performance_mode=efs.PerformanceMode.GENERAL_PURPOSE,
            throughput_mode=efs.ThroughputMode.BURSTING,
            # Keep case data if the stack is deleted by mistake. Delete the volume manually.
            removal_policy=RemovalPolicy.RETAIN,
        )
        access_point = file_system.add_access_point(
            "AppData",
            path="/mmil",
            create_acl=efs.Acl(owner_uid=APP_UID, owner_gid=APP_UID, permissions="750"),
            posix_user=efs.PosixUser(uid=APP_UID, gid=APP_UID),
        )

        # --- Load balancer (restricted to the allowed client IPs) --------------------------------
        alb_sg = ec2.SecurityGroup(
            self,
            "AlbSecurityGroup",
            vpc=vpc,
            # Changing this text would replace the security group, so it stays as first deployed.
            description="MMIL demo ALB - allowed client IPs only",
            allow_all_outbound=True,
        )
        for cidr in allowed_cidrs:
            alb_sg.add_ingress_rule(ec2.Peer.ipv4(cidr), ec2.Port.tcp(80), "MMIL allowed client")

        alb = elbv2.ApplicationLoadBalancer(
            self,
            "Alb",
            vpc=vpc,
            internet_facing=True,
            security_group=alb_sg,
            vpc_subnets=public_subnets,
            idle_timeout=Duration.seconds(300),
        )
        listener = alb.add_listener("Http", port=80, open=False)

        # --- Task: web (nginx) + API + worker ----------------------------------------------------
        cluster = ecs.Cluster(self, "Cluster", vpc=vpc)
        task = ecs.FargateTaskDefinition(self, "Task", cpu=1024, memory_limit_mib=3072)
        task.add_volume(
            name="data",
            efs_volume_configuration=ecs.EfsVolumeConfiguration(
                file_system_id=file_system.file_system_id,
                transit_encryption="ENABLED",
                authorization_config=ecs.AuthorizationConfig(
                    access_point_id=access_point.access_point_id, iam="ENABLED"
                ),
            ),
        )
        file_system.grant(
            task.task_role, "elasticfilesystem:ClientMount", "elasticfilesystem:ClientWrite"
        )

        api_image = ecs.ContainerImage.from_asset(
            REPO_ROOT, file="infra/api.Dockerfile", platform=ecr_assets.Platform.LINUX_AMD64
        )
        web_image = ecs.ContainerImage.from_asset(
            REPO_ROOT, file="infra/web.Dockerfile", platform=ecr_assets.Platform.LINUX_AMD64
        )

        environment = {
            "IDP_ENVIRONMENT": "development",
            "IDP_AUTH_MODE": "demo",
            "IDP_DATABASE_URL": "sqlite:////data/idp.db",
            "IDP_OBJECT_ROOT": "/data/objects",
            "IDP_DOCUMENT_TYPE_PATH": "/app/config/document-types/medical-report.v1.json",
            "IDP_PRODUCT_CATALOGUE_PATH": "/app/config/products",
            "IDP_UNDERWRITING_RULES_PATH": "/app/config/underwriting",
            "IDP_STORAGE_BACKEND": "local",
            "IDP_QUEUE_BACKEND": "database",
            "IDP_SCANNER_BACKEND": "development-basic",
            "IDP_OCR_PROVIDER": "rapidocr",
            "IDP_EXTRACTION_PROVIDER": "azure-openai",
            "IDP_ALLOWED_PROVIDERS": "azure-openai",
            "IDP_EXTERNAL_PROVIDER_APPROVED": "true",
            "IDP_MODEL_ID": model_id,
            "IDP_MODEL_ENDPOINT": model_endpoint,
            "IDP_MODEL_API_VERSION": model_api_version,
        }
        # ECS reads secrets only when a task starts. Changing this value (-c restart=<anything>)
        # creates a new task definition revision, so a changed key or password takes effect.
        if restart_token:
            environment["MMIL_RESTART_TOKEN"] = restart_token
        secrets = {"IDP_MODEL_API_KEY": ecs.Secret.from_secrets_manager(model_secret)}

        def log_driver(name: str) -> ecs.LogDriver:
            group = logs.LogGroup(
                self,
                f"{name.capitalize()}Logs",
                log_group_name=f"/mmil/{stage}/{name}",
                retention=logs.RetentionDays.ONE_MONTH,
                removal_policy=RemovalPolicy.DESTROY,
            )
            return ecs.LogDrivers.aws_logs(stream_prefix=name, log_group=group)

        data_mount = ecs.MountPoint(container_path="/data", source_volume="data", read_only=False)

        api = task.add_container(
            "api",
            image=api_image,
            environment=environment,
            secrets=secrets,
            logging=log_driver("api"),
            port_mappings=[ecs.PortMapping(container_port=8000)],
            health_check=ecs.HealthCheck(
                command=[
                    "CMD",
                    "python",
                    "-c",
                    "import urllib.request; "
                    "urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health/live')",
                ],
                interval=Duration.seconds(15),
                timeout=Duration.seconds(5),
                retries=5,
                start_period=Duration.seconds(90),
            ),
        )
        api.add_mount_points(data_mount)

        # Starts after the API is healthy, so the two never create the schema at the same time.
        worker = task.add_container(
            "worker",
            image=api_image,
            command=["python", "-m", "idp.worker"],
            environment=environment,
            secrets=secrets,
            logging=log_driver("worker"),
        )
        worker.add_mount_points(data_mount)
        worker.add_container_dependencies(
            ecs.ContainerDependency(container=api, condition=ecs.ContainerDependencyCondition.HEALTHY)
        )

        web = task.add_container(
            "web",
            image=web_image,
            environment={"MMIL_RESTART_TOKEN": restart_token} if restart_token else None,
            secrets={"SITE_PASSWORD": ecs.Secret.from_secrets_manager(auth_secret)},
            logging=log_driver("web"),
            port_mappings=[ecs.PortMapping(container_port=8080)],
        )
        # nginx only needs the API process started; it answers 502 on /api until the API is ready.
        web.add_container_dependencies(
            ecs.ContainerDependency(container=api, condition=ecs.ContainerDependencyCondition.START)
        )

        service = ecs.FargateService(
            self,
            "Service",
            cluster=cluster,
            task_definition=task,
            desired_count=1,
            vpc_subnets=private_subnets,
            assign_public_ip=False,
            min_healthy_percent=0,
            max_healthy_percent=100,
            circuit_breaker=ecs.DeploymentCircuitBreaker(rollback=True),
            health_check_grace_period=Duration.minutes(5),
        )
        file_system.connections.allow_default_port_from(service, "MMIL task to EFS")

        listener.add_targets(
            "Web",
            port=8080,
            protocol=elbv2.ApplicationProtocol.HTTP,
            targets=[service.load_balancer_target(container_name="web", container_port=8080)],
            health_check=elbv2.HealthCheck(path="/healthz", healthy_http_codes="200"),
            deregistration_delay=Duration.seconds(10),
        )

        CfnOutput(self, "AppUrl", value=f"http://{alb.load_balancer_dns_name}")
        CfnOutput(self, "ClusterName", value=cluster.cluster_name)
        CfnOutput(self, "ServiceName", value=service.service_name)
        CfnOutput(self, "DataFileSystemId", value=file_system.file_system_id)
