from pathlib import Path

from idp.document_types import DocumentTypeRegistry

registry = DocumentTypeRegistry.load_catalog(Path("config/document-types/medical-report.v1.json"))
print(sorted(registry._definitions))
