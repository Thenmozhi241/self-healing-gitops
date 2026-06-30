FROM python:3.10-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app.py .

EXPOSE 5000

ENV APP_ENV=production
ENV RELEASE_VERSION=v1.0.0

CMD ["python", "app.py"]
