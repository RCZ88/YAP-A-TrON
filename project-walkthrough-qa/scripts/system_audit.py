import os
import sqlite3
import socket
from dotenv import load_dotenv

def check_env():
    print("--- Checking Environment Variables ---")
    load_dotenv()
    required_keys = ["OPENAI_API_KEY", "GROQ_API_KEY", "DATABASE_URL"]
    for key in required_keys:
        if os.getenv(key):
            print(f"[OK] {key} is set.")
        else:
            print(f"[MISSING] {key} is NOT set.")

def check_db():
    print("
--- Checking Database Connectivity ---")
    db_path = "productivity.db"
    if not os.path.exists(db_path):
        print(f"[ERROR] {db_path} not found.")
        return
    try:
        conn = sqlite3.connect(db_path)
        cursor = conn.cursor()
        cursor.execute("SELECT name FROM sqlite_master WHERE type='table';")
        tables = cursor.fetchall()
        print(f"[OK] Connected to {db_path}. Tables found: {[t[0] for t in tables]}")
        conn.close()
    except Exception as e:
        print(f"[ERROR] Database connection failed: {e}")

def check_port(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        return s.connect_ex(('localhost', port)) == 0

def check_ports():
    print("
--- Checking Ports ---")
    ports = [8000, 3000] # Backend, Frontend
    for port in ports:
        if check_port(port):
            print(f"[BUSY] Port {port} is in use.")
        else:
            print(f"[FREE] Port {port} is free.")

if __name__ == "__main__":
    check_env()
    check_db()
    check_ports()
