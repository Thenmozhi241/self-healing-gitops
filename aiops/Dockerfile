FROM python:3.10-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY aiops_controller.py .

ENV PROMETHEUS_URL=http://prometheus-operated.monitoring.svc.cluster.local:9090
ENV APP_METRICS_URL=http://self-healing-service.production.svc.cluster.local/metrics
ENV ARGOCD_SERVER=argocd-server.argocd.svc.cluster.local
ENV ARGOCD_APP_NAME=self-healing-environment

CMD ["python", "aiops_controller.py"]
