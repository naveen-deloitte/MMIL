"""CDK entry point for the MMIL demo deployment.

Deploys one self-contained stack (``Mmil-<stage>``) into the existing Launchpad VPC. It does not
modify any ``Launchpad-*`` stack. Required context: ``allowedCidrs`` (comma-separated client IPs).
"""

from __future__ import annotations

import os

import aws_cdk as cdk

from mmil_stack import MmilStack


def _list(value: str | None) -> list[str]:
    return [item.strip() for item in (value or "").split(",") if item.strip()]


app = cdk.App()


def ctx(name: str) -> str:
    value = app.node.try_get_context(name)
    if not value:
        raise SystemExit(f"Missing CDK context value '{name}'. Pass it with -c {name}=...")
    return str(value)


stage = ctx("stage")
allowed_cidrs = _list(app.node.try_get_context("allowedCidrs"))
if not allowed_cidrs:
    raise SystemExit(
        "Missing -c allowedCidrs=<your-ip>/32. The app uses demo sign-in, so access is "
        "limited to the listed IPs."
    )
if any(cidr in {"0.0.0.0/0", "::/0"} for cidr in allowed_cidrs):
    raise SystemExit("allowedCidrs must not be open to the whole internet (demo sign-in).")

MmilStack(
    app,
    f"Mmil-{stage}",
    stage=stage,
    vpc_id=ctx("vpcId"),
    public_subnet_ids=_list(ctx("publicSubnetIds")),
    private_subnet_ids=_list(ctx("privateSubnetIds")),
    allowed_cidrs=allowed_cidrs,
    model_id=ctx("modelId"),
    model_endpoint=ctx("modelEndpoint"),
    model_api_version=ctx("modelApiVersion"),
    env=cdk.Environment(account=os.environ.get("CDK_DEFAULT_ACCOUNT"), region=ctx("region")),
)
cdk.Tags.of(app).add("Project", "MMIL")
cdk.Tags.of(app).add("Stage", stage)

app.synth()
