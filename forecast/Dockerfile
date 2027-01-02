FROM python:3.12-slim
WORKDIR /app
COPY requirements-test.txt requirements.txt ./
RUN pip install --no-cache-dir -r requirements-test.txt
COPY app.py test_app.py benchmark.py test_benchmark.py ./
USER 10001
RUN python -m pytest -q -p no:cacheprovider
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
