import re
import time
import urllib3
import requests
import feedparser
from datetime import datetime
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

FEED_URL = "https://cloud.google.com/feeds/bigquery-release-notes.xml"

# In-memory cache for feed data
cache = {
    "notes": [],
    "last_fetched": 0,
    "feed_meta": {}
}

# Disable insecure request warnings just in case
urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

def parse_entry_summary(summary):
    """Splits a feed entry's summary by h3 headers into structured notes."""
    parts = re.split(r'<h3>(.*?)</h3>', summary)
    notes = []
    if len(parts) > 1:
        # parts[0] is preceding content (usually empty)
        for i in range(1, len(parts), 2):
            category = parts[i].strip()
            content = parts[i+1] if i+1 < len(parts) else ""
            notes.append({
                "category": category,
                "content": content.strip()
            })
    else:
        notes.append({
            "category": "Update",
            "content": summary.strip()
        })
    return notes

def fetch_and_parse_feed():
    """Fetches the RSS feed and parses it into cached structured notes."""
    now = time.time()
    # Cache for 10 minutes (600 seconds)
    if cache["notes"] and (now - cache["last_fetched"]) < 600:
        return cache["notes"], cache["feed_meta"]

    try:
        # Fetch RSS feed with a timeout
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        }
        response = requests.get(FEED_URL, headers=headers, timeout=15, verify=False)
        response.raise_for_status()
        
        # Parse RSS using feedparser
        feed = feedparser.parse(response.text)
        
        notes_list = []
        note_id_counter = 1
        
        for entry in feed.entries:
            date_str = entry.get("title", "Unknown Date")
            link = entry.get("link", "")
            feed_id = entry.get("id", "")
            summary = entry.get("summary", "")
            
            # Try to parse date for sorting/filtering
            parsed_date = None
            for fmt in ("%B %d, %Y", "%b %d, %Y"):
                try:
                    parsed_date = datetime.strptime(date_str.strip(), fmt)
                    break
                except ValueError:
                    continue
            
            year = parsed_date.strftime("%Y") if parsed_date else "Unknown"
            month = parsed_date.strftime("%B") if parsed_date else "Unknown"
            date_iso = parsed_date.strftime("%Y-%m-%d") if parsed_date else ""
            timestamp = int(parsed_date.timestamp()) if parsed_date else 0
            
            # Split summary into separate updates
            sub_notes = parse_entry_summary(summary)
            for idx, sub_note in enumerate(sub_notes):
                # Generate a unique slug ID for routing/sharing
                clean_date = re.sub(r'[^a-zA-Z0-9]', '-', date_str.lower())
                clean_cat = re.sub(r'[^a-zA-Z0-9]', '-', sub_note["category"].lower())
                note_id = f"note-{clean_date}-{clean_cat}-{idx+1}"
                
                notes_list.append({
                    "id": note_id,
                    "date": date_str,
                    "date_iso": date_iso,
                    "timestamp": timestamp,
                    "year": year,
                    "month": month,
                    "category": sub_note["category"],
                    "content": sub_note["content"],
                    "link": link,
                    "feed_id": feed_id
                })
                note_id_counter += 1

        # Sort notes by date timestamp descending
        notes_list.sort(key=lambda x: x["timestamp"], reverse=True)
        
        cache["notes"] = notes_list
        cache["last_fetched"] = now
        cache["feed_meta"] = {
            "title": feed.feed.get("title", "BigQuery Release Notes"),
            "link": feed.feed.get("link", "https://cloud.google.com/bigquery/docs/release-notes"),
            "last_fetched_str": datetime.fromtimestamp(now).strftime("%Y-%m-%d %H:%M:%S")
        }
        
    except Exception as e:
        print(f"Error fetching/parsing feed: {e}")
        # If fetch fails but we have cached data, keep using cached data
        if not cache["notes"]:
            cache["notes"] = []
            cache["feed_meta"] = {
                "title": "BigQuery Release Notes (Offline)",
                "link": "https://cloud.google.com/bigquery/docs/release-notes",
                "error": str(e),
                "last_fetched_str": "Failed to fetch"
            }
            
    return cache["notes"], cache["feed_meta"]

@app.route("/")
def index():
    # Trigger initial fetch or load from cache
    fetch_and_parse_feed()
    return render_template("index.html")

@app.route("/api/notes")
def api_notes():
    # Force refresh if requested via query param
    force_refresh = request.args.get("refresh", "false").lower() == "true"
    if force_refresh:
        cache["last_fetched"] = 0
    
    notes, meta = fetch_and_parse_feed()
    return jsonify({
        "notes": notes,
        "meta": meta
    })

if __name__ == "__main__":
    app.run(debug=True, host="0.0.0.0", port=5000)
