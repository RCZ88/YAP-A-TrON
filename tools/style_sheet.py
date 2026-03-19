#!/usr/bin/env python3
"""
Style sheet tool for NeuroQuant-style agent logging ecosystem.
Applies ALTERMINAL dark theme to Google Spreadsheet.
"""

import sys
import os
import json

# Windows UTF-8 fix
if sys.platform == 'win32':
    import io
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

try:
    import gspread
    from google.oauth2.service_account import Credentials
    from googleapiclient.discovery import build
except ImportError as e:
    print(f"[ERROR] Missing required packages: {e}")
    print("Please install with: pip install gspread google-auth google-api-python-client")
    sys.exit(1)

def apply_theme():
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

        # Build the sheets service
        service = build('sheets', 'v4', credentials=creds)
        sheet = service.spreadsheets()

        # First, get existing sheet metadata to clear conditional formatting rules
        spreadsheet_metadata = sheet.get(spreadsheetId=spreadsheet_id).execute()
        sheets = spreadsheet_metadata.get('sheets', [])

        target_sheet = None
        for s in sheets:
            if s.get('properties', {}).get('sheetId') == sheet_id:
                target_sheet = s
                break

        if not target_sheet:
            print(f"[ERROR] Sheet with ID {sheet_id} not found")
            sys.exit(1)

        # Clear all existing conditional format rules
        requests = []
        conditional_formats = target_sheet.get('conditionalFormats', [])
        for i in range(len(conditional_formats) - 1, -1, -1):
            rule = conditional_formats[i]
            requests.append({
                'deleteConditionalFormatRule': {
                    'index': rule.get('index', 0),
                    'sheetId': sheet_id
                }
            })

        # Apply sheet properties
        requests.extend([
            # Tab color
            {
                'updateSheetProperties': {
                    'properties': {
                        'sheetId': sheet_id,
                        'tabColor': {
                            'red': 0.80,
                            'green': 1.00,
                            'blue': 0.00
                        }
                    },
                    'fields': 'tabColor'
                }
            },
            # Freeze row 1
            {
                'updateSheetProperties': {
                    'properties': {
                        'sheetId': sheet_id,
                        'gridProperties': {
                            'frozenRowCount': 1
                        }
                    },
                    'fields': 'gridProperties.frozenRowCount'
                }
            }
        ])

        # Apply column widths
        column_widths = [160, 220, 320, 260, 195, 195, 115]
        for i, width in enumerate(column_widths):
            requests.append({
                'updateDimensionProperties': {
                    'range': {
                        'sheetId': sheet_id,
                        'dimension': 'COLUMNS',
                        'startIndex': i,
                        'endIndex': i + 1
                    },
                    'properties': {
                        'pixelSize': width
                    },
                    'fields': 'pixelSize'
                }
            })

        # Apply row heights
        requests.extend([
            # Header row height
            {
                'updateDimensionProperties': {
                    'range': {
                        'sheetId': sheet_id,
                        'dimension': 'ROWS',
                        'startIndex': 0,
                        'endIndex': 1
                    },
                    'properties': {
                        'pixelSize': 40
                    },
                    'fields': 'pixelSize'
                }
            },
            # Body rows height
            {
                'updateDimensionProperties': {
                    'range': {
                        'sheetId': sheet_id,
                        'dimension': 'ROWS',
                        'startIndex': 1,
                        'endIndex': 1000
                    },
                    'properties': {
                        'pixelSize': 22
                    },
                    'fields': 'pixelSize'
                }
            }
        ])

        # Apply header row styling
        requests.append({
            'repeatCell': {
                'range': {
                    'sheetId': sheet_id,
                    'startRowIndex': 0,
                    'endRowIndex': 1,
                    'startColumnIndex': 0,
                    'endColumnIndex': 7
                },
                'cell': {
                    'userEnteredFormat': {
                        'backgroundColor': {
                            'red': 0.05,
                            'green': 0.05,
                            'blue': 0.07
                        },
                        'textFormat': {
                            'fontFamily': 'Courier New',
                            'fontSize': 11,
                            'bold': True,
                            'foregroundColor': {
                                'red': 0.80,
                                'green': 1.00,
                                'blue': 0.00
                            }
                        },
                        'horizontalAlignment': 'CENTER',
                        'verticalAlignment': 'MIDDLE',
                        'wrapStrategy': 'CLIP'
                    }
                },
                'fields': 'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment,wrapStrategy)'
            }
        })

        # Apply body base styling
        requests.append({
            'repeatCell': {
                'range': {
                    'sheetId': sheet_id,
                    'startRowIndex': 1,
                    'endRowIndex': 1000,
                    'startColumnIndex': 0,
                    'endColumnIndex': 7
                },
                'cell': {
                    'userEnteredFormat': {
                        'backgroundColor': {
                            'red': 0.09,
                            'green': 0.09,
                            'blue': 0.12
                        },
                        'textFormat': {
                            'fontFamily': 'Courier New',
                            'fontSize': 9,
                            'foregroundColor': {
                                'red': 0.95,
                                'green': 0.95,
                                'blue': 0.97
                            }
                        },
                        'verticalAlignment': 'TOP',
                        'wrapStrategy': 'WRAP'
                    }
                },
                'fields': 'userEnteredFormat(backgroundColor,textFormat,verticalAlignment,wrapStrategy)'
            }
        })

        # Apply column overrides
        requests.extend([
            # Column A (Timestamp)
            {
                'repeatCell': {
                    'range': {
                        'sheetId': sheet_id,
                        'startRowIndex': 1,
                        'endRowIndex': 1000,
                        'startColumnIndex': 0,
                        'endColumnIndex': 1
                    },
                    'cell': {
                        'userEnteredFormat': {
                            'textFormat': {
                                'fontSize': 8,
                                'foregroundColor': {
                                    'red': 0.50,
                                    'green': 0.50,
                                    'blue': 0.55
                                },
                                'bold': False
                            },
                            'horizontalAlignment': 'CENTER',
                            'verticalAlignment': 'MIDDLE',
                            'wrapStrategy': 'CLIP'
                        }
                    },
                    'fields': 'userEnteredFormat(textFormat,horizontalAlignment,verticalAlignment,wrapStrategy)'
                }
            },
            # Column B (Task)
            {
                'repeatCell': {
                    'range': {
                        'sheetId': sheet_id,
                        'startRowIndex': 1,
                        'endRowIndex': 1000,
                        'startColumnIndex': 1,
                        'endColumnIndex': 2
                    },
                    'cell': {
                        'userEnteredFormat': {
                            'textFormat': {
                                'fontSize': 9,
                                'bold': True,
                                'foregroundColor': {
                                    'red': 0.80,
                                    'green': 1.00,
                                    'blue': 0.00
                                }
                            },
                            'verticalAlignment': 'TOP',
                            'wrapStrategy': 'WRAP'
                        }
                    },
                    'fields': 'userEnteredFormat(textFormat,verticalAlignment,wrapStrategy)'
                }
            },
            # Column G (Agent)
            {
                'repeatCell': {
                    'range': {
                        'sheetId': sheet_id,
                        'startRowIndex': 1,
                        'endRowIndex': 1000,
                        'startColumnIndex': 6,
                        'endColumnIndex': 7
                    },
                    'cell': {
                        'userEnteredFormat': {
                            'textFormat': {
                                'fontSize': 9,
                                'bold': True,
                                'foregroundColor': {
                                    'red': 0.95,
                                    'green': 0.95,
                                    'blue': 0.97
                                }
                            },
                            'horizontalAlignment': 'CENTER',
                            'verticalAlignment': 'MIDDLE',
                            'wrapStrategy': 'CLIP'
                        }
                    },
                    'fields': 'userEnteredFormat(textFormat,horizontalAlignment,verticalAlignment,wrapStrategy)'
                }
            }
        ])

        # Apply conditional format rules
        conditional_rules = [
            # Alternate even rows
            {
                'addConditionalFormatRule': {
                    'rule': {
                        'ranges': [{
                            'sheetId': sheet_id,
                            'startRowIndex': 1,
                            'endRowIndex': 1000,
                            'startColumnIndex': 0,
                            'endColumnIndex': 7
                        }],
                        'booleanRule': {
                            'condition': {
                                'type': 'CUSTOM_FORMULA',
                                'values': [{'userEnteredValue': '=ISEVEN(ROW())'}]
                            },
                            'format': {
                                'backgroundColor': {
                                    'red': 0.12,
                                    'green': 0.12,
                                    'blue': 0.16
                                }
                            }
                        }
                    },
                    'index': 0
                }
            },
            # Agent col G contains "claude"
            {
                'addConditionalFormatRule': {
                    'rule': {
                        'ranges': [{
                            'sheetId': sheet_id,
                            'startRowIndex': 1,
                            'endRowIndex': 1000,
                            'startColumnIndex': 6,
                            'endColumnIndex': 7
                        }],
                        'booleanRule': {
                            'condition': {
                                'type': 'TEXT_CONTAINS',
                                'values': [{'userEnteredValue': 'claude'}]
                            },
                            'format': {
                                'backgroundColor': {
                                    'red': 0.55,
                                    'green': 0.00,
                                    'blue': 0.72
                                },
                                'textFormat': {
                                    'foregroundColor': {
                                        'red': 1.00,
                                        'green': 0.88,
                                        'blue': 1.00
                                    },
                                    'bold': True
                                }
                            }
                        }
                    },
                    'index': 0
                }
            },
            # Agent col G contains "qwen"
            {
                'addConditionalFormatRule': {
                    'rule': {
                        'ranges': [{
                            'sheetId': sheet_id,
                            'startRowIndex': 1,
                            'endRowIndex': 1000,
                            'startColumnIndex': 6,
                            'endColumnIndex': 7
                        }],
                        'booleanRule': {
                            'condition': {
                                'type': 'TEXT_CONTAINS',
                                'values': [{'userEnteredValue': 'qwen'}]
                            },
                            'format': {
                                'backgroundColor': {
                                    'red': 0.00,
                                    'green': 0.55,
                                    'blue': 0.45
                                },
                                'textFormat': {
                                    'foregroundColor': {
                                        'red': 0.85,
                                        'green': 1.00,
                                        'blue': 0.95
                                    },
                                    'bold': True
                                }
                            }
                        }
                    },
                    'index': 0
                }
            },
            # Blocked col E not empty and not "None"/"none"
            {
                'addConditionalFormatRule': {
                    'rule': {
                        'ranges': [{
                            'sheetId': sheet_id,
                            'startRowIndex': 1,
                            'endRowIndex': 1000,
                            'startColumnIndex': 4,
                            'endColumnIndex': 5
                        }],
                        'booleanRule': {
                            'condition': {
                                'type': 'CUSTOM_FORMULA',
                                'values': [{'userEnteredValue': '=AND(E2<>"",E2<>"None",E2<>"none")'}]
                            },
                            'format': {
                                'backgroundColor': {
                                    'red': 0.65,
                                    'green': 0.28,
                                    'blue': 0.00
                                },
                                'textFormat': {
                                    'foregroundColor': {
                                        'red': 1.00,
                                        'green': 0.90,
                                        'blue': 0.60
                                    },
                                    'bold': True
                                }
                            }
                        }
                    },
                    'index': 0
                }
            },
            # Done col C not empty and not "None"/"none"
            {
                'addConditionalFormatRule': {
                    'rule': {
                        'ranges': [{
                            'sheetId': sheet_id,
                            'startRowIndex': 1,
                            'endRowIndex': 1000,
                            'startColumnIndex': 2,
                            'endColumnIndex': 3
                        }],
                        'booleanRule': {
                            'condition': {
                                'type': 'CUSTOM_FORMULA',
                                'values': [{'userEnteredValue': '=AND(C2<>"",C2<>"None",C2<>"none")'}]
                            },
                            'format': {
                                'backgroundColor': {
                                    'red': 0.05,
                                    'green': 0.28,
                                    'blue': 0.10
                                },
                                'textFormat': {
                                    'foregroundColor': {
                                        'red': 0.70,
                                        'green': 1.00,
                                        'blue': 0.75
                                    },
                                    'bold': True
                                }
                            }
                        }
                    },
                    'index': 0
                }
            }
        ]

        requests.extend(conditional_rules)

        # Execute all requests in a batch
        if requests:
            body = {'requests': requests}
            response = sheet.batchUpdate(spreadsheetId=spreadsheet_id, body=body).execute()
            print(f"[OK] Applied theme to spreadsheet {spreadsheet_id}")

    except Exception as e:
        print(f"[ERROR] Failed to apply theme: {e}")
        sys.exit(1)

if __name__ == '__main__':
    apply_theme()