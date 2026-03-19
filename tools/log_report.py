#!/usr/bin/env python3
"""
Log report tool for NeuroQuant-style agent logging ecosystem.
Logs task information to a Google Spreadsheet with structured formatting.
"""

import argparse
import sys
import os
from datetime import datetime
import json

# Windows UTF-8 fix
if sys.platform == 'win32':
    import io
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

try:
    import gspread
    from google.oauth2.service_account import Credentials
except ImportError as e:
    print(f"[ERROR] Missing required packages: {e}")
    print("Please install with: pip install gspread google-auth")
    sys.exit(1)

def main():
    parser = argparse.ArgumentParser(description='Log task report to Google Spreadsheet')
    parser.add_argument('--task', required=True, help='Task description')
    parser.add_argument('--done', help='What was completed')
    parser.add_argument('--changed', help='Changed files')
    parser.add_argument('--blocked', help='Blocked items')
    parser.add_argument('--assumptions', help='Assumptions made')
    parser.add_argument('--agent', help='Agent name')

    args = parser.parse_args()

    # Set defaults
    done = args.done or "None"
    changed = args.changed or "None"
    blocked = args.blocked or "None"
    assumptions = args.assumptions or "None"
    agent = args.agent or "unknown"

    # Get timestamp
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    # Load credentials
    try:
        creds_path = os.path.join(os.getcwd(), 'credentials.json')
        if not os.path.exists(creds_path):
            print(f"[ERROR] credentials.json not found at {creds_path}")
            sys.exit(1)

        with open(creds_path, 'r') as f:
            credentials = json.load(f)

        scopes = ['https://www.googleapis.com/auth/spreadsheets']
        creds = Credentials.from_service_account_info(credentials, scopes=scopes)
        client = gspread.authorize(creds)
    except Exception as e:
        print(f"[ERROR] Failed to authenticate with Google Sheets: {e}")
        sys.exit(1)

    # Extract spreadsheet info from credentials.json
    try:
        spreadsheet_id = credentials.get('spreadsheet_id', '')
        sheet_id = credentials.get('sheet_id', 0)

        if not spreadsheet_id:
            print("[ERROR] spreadsheet_id not found in credentials.json")
            sys.exit(1)

        # Open spreadsheet and worksheet
        spreadsheet = client.open_by_key(spreadsheet_id)
        worksheet = spreadsheet.get_worksheet_by_id(sheet_id)

        # Append row
        row_data = [timestamp, args.task, done, changed, blocked, assumptions, agent]
        worksheet.append_row(row_data)

        print(f"[OK] {timestamp} - Logged task: {args.task}")
    except Exception as e:
        print(f"[ERROR] Failed to write to spreadsheet: {e}")
        sys.exit(1)

if __name__ == '__main__':
    main()