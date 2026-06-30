import os
import time
import random
from flask import Flask, jsonify, request, Response
from prometheus_client import generate_latest, CONTENT_TYPE_LATEST, Counter, Histogram

app = Flask(__name__)

# System configuration and state
VERSION = os.getenv("RELEASE_VERSION", "v1.0.0")
BUG_ACTIVE = False

# Prometheus Metrics definition
REQUEST_COUNT = Counter(
    "http_requests_total",
    "Total HTTP Requests",
    ["method", "endpoint", "status"]
)

REQUEST_LATENCY = Histogram(
    "http_request_duration_seconds",
    "HTTP Request Latency in seconds",
    ["method", "endpoint"]
)

@app.before_request
def before_request():
    request.start_time = time.time()

@app.after_request
def after_request(response):
    # Record Prometheus metrics
    latency = time.time() - request.start_time
    REQUEST_COUNT.labels(
        method=request.method,
        endpoint=request.path,
        status=response.status_code
    ).inc()
    
    # Avoid logging metrics endpoint latency itself
    if request.path != "/metrics":
        REQUEST_LATENCY.labels(
            method=request.method,
            endpoint=request.path
        ).observe(latency)
        
    return response

@app.route("/")
def home():
    return jsonify({
        "status": "online",
        "service": "payment-api",
        "version": VERSION,
        "environment": os.getenv("APP_ENV", "production"),
        "bug_active": BUG_ACTIVE
    })

@app.route("/healthz")
def healthz():
    # If the bug is active and we are version 2, we might fail health check or just return 200 but high error rates elsewhere
    # Usually a self-healing AIOps environment tracks transaction metrics, not just healthz
    return jsonify({"status": "healthy", "version": VERSION})

@app.route("/api/pay", methods=["POST"])
def pay():
    # Simulate payment processing
    # If VERSION is v2.0.0 and bug is active, fail frequently with HTTP 500
    if VERSION == "v2.0.0" and BUG_ACTIVE:
        # Simulate high error rates
        if random.random() < 0.75: # 75% error rate
            time.sleep(random.uniform(0.5, 2.0)) # Add slow performance latency
            return jsonify({
                "error": "PaymentProcessorException",
                "message": "Failed to connect to bank gateway (timeout)",
                "code": 500
            }), 500
            
    # Stable path
    time.sleep(random.uniform(0.05, 0.2)) # Normal fast database latency
    return jsonify({
        "transaction_id": f"txn_{random.randint(100000, 999999)}",
        "status": "success",
        "amount": request.json.get("amount", 99.99) if request.is_json else 99.99
    }), 200

@app.route("/metrics")
def metrics():
    # Prometheus endpoint
    return Response(generate_latest(), mimetype=CONTENT_TYPE_LATEST)

@app.route("/simulate/bug", methods=["POST"])
def toggle_bug():
    global BUG_ACTIVE
    data = request.get_json() or {}
    active = data.get("active", True)
    BUG_ACTIVE = active
    return jsonify({
        "message": f"Bug simulation state set to {BUG_ACTIVE}",
        "bug_active": BUG_ACTIVE,
        "version": VERSION
    })

if __name__ == "__main__":
    port = int(os.getenv("PORT", 5000))
    print(f"Starting payment-api version {VERSION} on port {port}...")
    app.run(host="0.0.0.0", port=port)
