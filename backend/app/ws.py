from fastapi import WebSocket


class Hub:
    """Gestionnaire des connexions WebSocket, indexées par identifiant utilisateur."""

    def __init__(self) -> None:
        self.conns: dict[int, set[WebSocket]] = {}

    async def connect(self, uid: int, ws: WebSocket) -> None:
        await ws.accept()
        self.conns.setdefault(uid, set()).add(ws)

    def disconnect(self, uid: int, ws: WebSocket) -> None:
        self.conns.get(uid, set()).discard(ws)

    async def send(self, ids, payload: dict) -> None:
        for uid in set(ids):
            for ws in list(self.conns.get(uid, ())):
                try:
                    await ws.send_json(payload)
                except Exception:
                    self.disconnect(uid, ws)


hub = Hub()
