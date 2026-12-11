from fastapi import FastAPI

app = FastAPI(title="Jenkins CI/CD Python demo")


@app.get("/")
def index():
    return {"message": "Hello from Python 3.13 / Jenkins"}


@app.get("/health")
def health():
    return {"status": "ok"}
