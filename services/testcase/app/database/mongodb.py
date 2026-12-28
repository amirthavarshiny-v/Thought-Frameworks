import os
from pymongo import MongoClient

MONGO_URL = os.getenv("MONGO_URL", "mongodb://localhost:27017/")
client = MongoClient(
    MONGO_URL,
    serverSelectionTimeoutMS=int(os.getenv("MONGO_TIMEOUT_MS", "5000")),
    connectTimeoutMS=5000,
)
db = client[os.getenv("MONGO_DATABASE", "testcase_agent")]
test_cases_collection = db["test_cases"]
