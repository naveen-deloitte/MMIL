# API and worker image for the AWS demo deployment. Same code as Dockerfile.api, plus local OCR
# (RapidOCR) so scanned Aadhaar / PAN images can be read.
FROM python:3.12.8-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

# OpenCV (pulled in by RapidOCR) needs these shared libraries.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home --uid 10001 appuser
WORKDIR /app
COPY pyproject.toml README.md ./
COPY backend ./backend
COPY config ./config
RUN python -m pip install --upgrade pip && python -m pip install ".[aws,ocr]"

RUN mkdir -p /data && chown -R appuser:appuser /app /data
USER appuser
EXPOSE 8000
CMD ["uvicorn", "idp.api.app:app", "--host", "127.0.0.1", "--port", "8000", "--no-access-log"]
