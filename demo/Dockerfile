FROM python:3.12-slim
WORKDIR /app
COPY partner.py .
RUN mkdir -p /data && chown 10001:10001 /data
USER 10001
CMD ["python", "partner.py"]
