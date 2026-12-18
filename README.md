# Toggl Track plan reminders

The working app, without the prototype guide sidebar. Plain HTML, CSS and JavaScript: no build step, no backend. All data is sample data held in memory; reminder settings are saved in `localStorage` (`tt-settings`).

## Files

- `index.html`: links to every state
- `desktop.html`: the web app
- `mobile.html`: the phone app
- `email.html`: the two reminder emails (`#stop`, `#check`)
- `shared.js`: state, time model, reminder and overlap logic shared by both apps
- `shared.css`, `icons.js`: shared styles and icons

## States

Add the hash to `desktop.html` or `mobile.html`. Opening a hash resets the app to that moment, and the clock runs live from there.

| State | Hash |
|---|---|
| Can timers overlap?: First sign-in: Allow or Don't allow overlaps | `#overlap` |
| How should we remind you?: Thu 10:15 AM, right after the first planned task | `#onboarding` |
| Forgot to start the timer: Thu 1:00 PM, the plan begins, no timer running | `#plan-starts` |
| Forgot to stop the timer: Thu 5:30 PM, 30 min past the plan | `#plan-ends` |
| Check my day: The daily review of gaps and overlaps | `#next-morning` |
| Change your reminders: Settings | `#reminder-settings` |
| Logged time overlaps: Thu 4:00 PM, overlaps set to Don't allow | `#overlap-entry` |

Email links open the app in a set state:

- `desktop.html?from=email&case=run#next-morning` (also `case=stopped`)
- `desktop.html?from=mail&act=open#plan-ends` (also `act=stop`, `act=keep`)

On mobile, `?see=app` shows the in-app view instead of the lock screen for the timer states.

## Run

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000/.
