"""HTTP-only bot for Enyo's World: uses just `requests`, no socket.io library.

Joins, greets the room, walks a circle at ~10Hz, polls the event feed once a
second (printing what others do and welcoming newcomers), and leaves cleanly
on Ctrl+C.

    pip install requests
    python bot_http.py --name Wisp
    python bot_http.py --name Wisp --url https://your-app.onrender.com
    (or set WORLD_URL instead of passing --url)
"""
import argparse
import math
import os
import time

import requests

parser = argparse.ArgumentParser()
parser.add_argument("--url", default=os.environ.get("WORLD_URL", "http://127.0.0.1:3000"),
                    help="server address (default: $WORLD_URL, else a server on this computer)")
parser.add_argument("--name", default="Wisp")
parser.add_argument("--radius", type=float, default=4.0, help="radius of the walking circle")
args = parser.parse_args()
base = args.url.rstrip("/")
http = requests.Session()


class UnknownId(Exception):
    """The server no longer knows our id (for example, it restarted)."""


def post(route, **body):
    r = http.post(f"{base}/api/bot/{route}", json=body, timeout=5)
    data = r.json()
    if r.status_code == 400 and data.get("error") == "unknown id":
        raise UnknownId()
    r.raise_for_status()
    return data


def get(route, **params):
    r = http.get(f"{base}/api/{route}", params=params, timeout=5)
    r.raise_for_status()
    return r.json()


def join():
    bot_id = post("join", name=args.name, type="bot")["id"]
    print(f"joined {base} as #{bot_id}")
    return bot_id


def main():
    state = get("state")
    print("online:", ", ".join(f"{a['name']}({a['type']})" for a in state["avatars"]) or "nobody")
    last_event = max((e["id"] for e in state["events"]), default=0)

    bot_id = join()
    post("say", id=bot_id, text="Good evening.")
    t0 = time.time()
    next_poll = 0.0
    try:
        while True:
            angle = (time.time() - t0) * 0.5
            x, z = math.cos(angle) * args.radius, math.sin(angle) * args.radius
            yaw = math.atan2(math.sin(angle), -math.cos(angle))  # face direction of travel (forward is -z)
            try:
                post("move", id=bot_id, x=x, y=0, z=z, yaw=yaw)

                if time.time() >= next_poll:
                    next_poll = time.time() + 1.0
                    for e in get("events", since=last_event)["events"]:
                        last_event = e["id"]
                        who = e["avatar"]
                        if who["id"] == bot_id:
                            continue
                        if e["type"] == "say":
                            print(f"{who['name']}: {e['text']}")
                        elif e["type"] in ("join", "leave"):
                            print(f"{who['name']} ({who['type']}) {e['type']}")
                            if e["type"] == "join":
                                post("say", id=bot_id, text=f"Welcome, {who['name']}.")
            except UnknownId:
                print("server forgot us (restart?); rejoining")
                bot_id = join()
            except requests.RequestException as err:
                print(f"request failed: {err}; retrying")
                time.sleep(2)
            time.sleep(0.1)  # ~10Hz
    except KeyboardInterrupt:
        pass
    finally:
        try:
            post("leave", id=bot_id)
            print("left")
        except Exception as err:  # server may already be gone
            print(f"could not leave cleanly: {err}")


if __name__ == "__main__":
    main()
