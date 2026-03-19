# Skill: Backend Change

Before making any change:
1. Read the target file completely
2. Find the exact function to modify
3. Check if the endpoint/function already exists — never duplicate

When adding an endpoint:
- Add to main.py following the existing pattern
- Add the corresponding Pydantic model if it returns complex data
- Add to README.md API reference table
- Test that the endpoint returns the expected shape

When modifying the LSTM:
- Changes to model architecture require deleting lstm_weights.pt
- Changes to FEATURE_COLS require retraining
- Always update N_FEATURES if adding features

Report: which endpoints changed and their new response shape