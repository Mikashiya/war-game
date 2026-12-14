"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { GameRoom, Player, Unit } from "@/lib/game";
import {
  HEX_RADIUS,
  getAttackRange,
  getMovementRange,
  hexDistance,
  isCoverHex,
  type UnitRole,
} from "@/lib/game-rules";

type RoomPreview = Pick<GameRoom, "id" | "name" | "status" | "players" | "round" | "updatedAt">;

async function readResponse<T>(response: Response): Promise<T> {
  const body: unknown = await response.json();
  if (!response.ok) {
    const message =
      body && typeof body === "object" && "error" in body && typeof body.error === "string"
        ? body.error
        : "Permintaan gagal.";
    throw new Error(message);
  }
  return body as T;
}

function playerColor(player: Player | undefined) {
  return player?.side === 0 ? "blue" : "red";
}

export default function GameClient() {
  const [rooms, setRooms] = useState<RoomPreview[]>([]);
  const [room, setRoom] = useState<GameRoom | null>(null);
  const [playerId, setPlayerId] = useState("");
  const [playerName, setPlayerName] = useState("");
  const [roomName, setRoomName] = useState("");
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [showGuide, setShowGuide] = useState(false);

  const currentPlayer = room?.players.find((player) => player.id === playerId);
  const activePlayer = room?.players.find((player) => player.id === room.currentTurnPlayerId);
  const selectedUnit = room?.units.find((unit) => unit.id === selectedUnitId) ?? null;
  const isMyTurn = room?.status === "playing" && room.currentTurnPlayerId === playerId;
  const ownedSites = room?.objectives.filter((site) => site.ownerId === playerId).length ?? 0;
  const captureTarget = useMemo(() => {
    if (!room || !selectedUnit) return null;
    return room.objectives.find(
      (site) =>
        site.ownerId !== playerId &&
        hexDistance(site, selectedUnit) <= 1,
    ) ?? null;
  }, [playerId, room, selectedUnit]);

  const refreshRooms = useCallback(async () => {
    try {
      const response = await fetch("/api/rooms", { cache: "no-store" });
      setRooms(await readResponse<RoomPreview[]>(response));
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal memuat daftar room.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    void fetch("/api/session", { cache: "no-store", signal: controller.signal })
      .then((response) => readResponse<{ playerId: string }>(response))
      .then((identity) => {
        if (cancelled) return;
        setPlayerId(identity.playerId);
        setPlayerName(window.localStorage.getItem("war-room-player-name") ?? "");
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "Gagal menyiapkan sesi pemain.");
        }
      });
    const interval = window.setInterval(() => void refreshRooms(), 4000);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(interval);
    };
  }, [refreshRooms]);

  const refreshRoom = useCallback(async (id: string) => {
    try {
      const response = await fetch(`/api/rooms/${id}`, { cache: "no-store" });
      setRoom(await readResponse<GameRoom>(response));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal menyinkronkan room.");
    }
  }, []);

  useEffect(() => {
    if (!room?.id) return;
    const interval = window.setInterval(() => void refreshRoom(room.id), 1800);
    return () => window.clearInterval(interval);
  }, [refreshRoom, room?.id]);

  function persistName() {
    const name = playerName.trim();
    if (!name) throw new Error("Isi nama komandan terlebih dahulu.");
    window.localStorage.setItem("war-room-player-name", name);
    return name;
  }

  async function createRoom() {
    setBusy(true);
    setError("");
    try {
      const name = persistName();
      const response = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: roomName.trim() || "Operation Iron Dawn",
          playerName: name,
        }),
      });
      const created = await readResponse<GameRoom>(response);
      setRoom(created);
      setRoomName("");
      await refreshRooms();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal membuat room.");
    } finally {
      setBusy(false);
    }
  }

  async function joinRoom(id: string) {
    setBusy(true);
    setError("");
    try {
      const name = persistName();
      const response = await fetch(`/api/rooms/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "join", playerName: name }),
      });
      const joined = await readResponse<GameRoom>(response);
      setRoom(joined);
      setSelectedUnitId(null);
      await refreshRooms();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal bergabung ke room.");
    } finally {
      setBusy(false);
    }
  }

  async function openRoom(id: string) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/rooms/${id}`, { cache: "no-store" });
      setRoom(await readResponse<GameRoom>(response));
      setSelectedUnitId(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal membuka room.");
    } finally {
      setBusy(false);
    }
  }

  async function sendAction(action: Record<string, string | number>) {
    if (!room) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/rooms/${room.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action),
      });
      const updated = await readResponse<GameRoom>(response);
      setRoom(updated);
      if (action.type === "end_turn") setSelectedUnitId(null);
      await refreshRooms();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Aksi gagal dilakukan.");
    } finally {
      setBusy(false);
    }
  }

  function handleCellClick(q: number, r: number) {
    if (!room || !isMyTurn || busy) return;
    const occupant = room.units.find((unit) => unit.q === q && unit.r === r);
    if (!selectedUnit) {
      if (occupant?.ownerId === playerId) setSelectedUnitId(occupant.id);
      return;
    }
    if (occupant?.ownerId === playerId) {
      setSelectedUnitId(occupant.id);
      return;
    }
    if (selectedUnit.ap < 1) return;
    if (occupant) {
      if (hexDistance(selectedUnit, occupant) <= getAttackRange(selectedUnit.role)) {
        void sendAction({ type: "attack", unitId: selectedUnit.id, targetId: occupant.id });
      }
      return;
    }
    if (room.bases.some((base) => base.q === q && base.r === r)) return;
    if (hexDistance(selectedUnit, { q, r }) <= getMovementRange(selectedUnit.role)) {
      void sendAction({ type: "move", unitId: selectedUnit.id, q, r });
    }
  }

  function leaveRoom() {
    setRoom(null);
    setSelectedUnitId(null);
    setError("");
    void refreshRooms();
  }

  if (room) {
    return (
      <>
        <GameView
          room={room}
          playerId={playerId}
          currentPlayer={currentPlayer}
          activePlayer={activePlayer}
          selectedUnit={selectedUnit}
          selectedUnitId={selectedUnitId}
          isMyTurn={Boolean(isMyTurn)}
          ownedSites={ownedSites}
          captureTarget={captureTarget}
          busy={busy}
          error={error}
          onCellClick={handleCellClick}
          onAction={sendAction}
          onLeave={leaveRoom}
          onOpenGuide={() => setShowGuide(true)}
        />
        {showGuide && <GameGuideModal onClose={() => setShowGuide(false)} />}
      </>
    );
  }

  return (
    <>
      <main className="lobby-shell">
      <header className="topbar">
        <Link className="brand" href="/">
          <span className="brand-mark">W</span>
          <span>WAR<span className="brand-light">ROOM</span></span>
        </Link>
        <div className="topbar-right">
          <span className="live-dot" />
          <span>GLOBAL OPERATIONS</span>
          <span className="topbar-divider" />
          <span className="mono">BUILD 01.08</span>
          <button className="guide-trigger" onClick={() => setShowGuide(true)}>PANDUAN</button>
        </div>
      </header>

      <section className="lobby-hero">
        <div className="hero-copy">
          <div className="eyebrow"><span /> TURN-BASED MULTIPLAYER STRATEGY</div>
          <h1>THE NEXT MOVE<br /><em>IS YOURS.</em></h1>
          <p>Deploy your squad. Secure the sectors. Outthink your opponent.</p>
        </div>
        <div className="hero-stats">
          <div><strong>02</strong><span>COMMANDERS</span></div>
          <div><strong>61</strong><span>HEX TILES</span></div>
          <div><strong>LIVE</strong><span>ROOM SYNC</span></div>
        </div>
      </section>

      <section className="lobby-grid">
        <div className="room-panel panel">
          <div className="section-heading">
            <div>
              <span className="eyebrow">DEPLOYMENT CHANNEL</span>
              <h2>Open operations <span className="count-pill">{rooms.length.toString().padStart(2, "0")}</span></h2>
            </div>
            <button className="icon-button" aria-label="Refresh rooms" onClick={() => void refreshRooms()}>↻</button>
          </div>
          <div className="room-list">
            {isLoading ? (
              <div className="empty-state"><span className="loader" />Scanning for open operations...</div>
            ) : rooms.length === 0 ? (
              <div className="empty-state">
                <span className="empty-crosshair">⌖</span>
                <strong>No active operations</strong>
                <span>Create a room or stand by for new deployments.</span>
              </div>
            ) : rooms.map((item) => {
              const isWaiting = item.status === "waiting";
              const isOwnRoom = item.players.some((player) => player.id === playerId);
              return (
                <article className="room-card" key={item.id}>
                  <div className="room-card-icon">⌖</div>
                  <div className="room-card-main">
                    <h3>{item.name}</h3>
                    <div className="room-meta">
                      <span className="mono">#{item.id}</span>
                      <span>{item.players.length}/2 COMMANDERS</span>
                      {!isWaiting && <span>ROUND {item.round}</span>}
                    </div>
                  </div>
                  <span className={`status-tag ${isWaiting ? "waiting" : "in-progress"}`}>
                    <i />{isWaiting ? "WAITING" : "IN PROGRESS"}
                  </span>
                  <button
                    className="join-button"
                    disabled={busy || !playerId || (!isWaiting && !isOwnRoom)}
                    onClick={() => void (isOwnRoom ? openRoom(item.id) : joinRoom(item.id))}
                  >
                    {isOwnRoom ? "RESUME ROOM" : "JOIN ROOM"}
                    <span>→</span>
                  </button>
                </article>
              );
            })}
          </div>
          <div className="panel-footnote"><span className="live-dot" /> ROOM LIST UPDATES AUTOMATICALLY</div>
        </div>

        <aside className="create-panel panel">
          <div className="create-top">
            <span className="eyebrow">NEW DEPLOYMENT</span>
            <span className="create-symbol">＋</span>
          </div>
          <h2>Start an<br /><em>operation.</em></h2>
          <p>Open a private tactical room and invite another commander to join the fight.</p>
          <label className="field-label" htmlFor="commander-name">COMMANDER CALLSIGN</label>
          <input
            id="commander-name"
            className="text-input"
            placeholder="e.g. Ghost"
            maxLength={20}
            value={playerName}
            onChange={(event) => setPlayerName(event.target.value)}
          />
          <label className="field-label" htmlFor="room-name">OPERATION NAME <span>OPTIONAL</span></label>
          <input
            id="room-name"
            className="text-input"
            placeholder="Operation Iron Dawn"
            maxLength={32}
            value={roomName}
            onChange={(event) => setRoomName(event.target.value)}
          />
          <button className="primary-button" disabled={busy || !playerId} onClick={() => void createRoom()}>
            {busy ? "DEPLOYING..." : "CREATE ROOM"} <span>↗</span>
          </button>
          <div className="create-note"><span>i</span> Your opponent can join instantly from the open operations list.</div>
        </aside>
      </section>
      {error && <div className="toast error-toast" role="alert">{error}</div>}
      <footer className="lobby-footer">
        <span>WARROOM / TACTICAL COMMAND SYSTEM</span>
        <span>PLAN · ADAPT · DOMINATE</span>
      </footer>
      </main>
      {showGuide && <GameGuideModal onClose={() => setShowGuide(false)} />}
    </>
  );
}

function GameView({
  room,
  playerId,
  currentPlayer,
  activePlayer,
  selectedUnit,
  selectedUnitId,
  isMyTurn,
  ownedSites,
  captureTarget,
  busy,
  error,
  onCellClick,
  onAction,
  onLeave,
  onOpenGuide,
}: {
  room: GameRoom;
  playerId: string;
  currentPlayer: Player | undefined;
  activePlayer: Player | undefined;
  selectedUnit: Unit | null;
  selectedUnitId: string | null;
  isMyTurn: boolean;
  ownedSites: number;
  captureTarget: GameRoom["objectives"][number] | null;
  busy: boolean;
  error: string;
  onCellClick: (q: number, r: number) => void;
  onAction: (action: Record<string, string | number>) => void;
  onLeave: () => void;
  onOpenGuide: () => void;
}) {
  const enemy = room.players.find((player) => player.id !== currentPlayer?.id);
  const ownUnits = room.units.filter((unit) => unit.ownerId === currentPlayer?.id);
  const enemyUnits = room.units.filter((unit) => unit.ownerId === enemy?.id);
  const turnLabel =
    room.status === "finished"
      ? "OPERASI SELESAI"
      : !currentPlayer
        ? "SESI PEMAIN TIDAK COCOK"
        : isMyTurn
          ? "GILIRANMU"
          : `GILIRAN ${activePlayer?.name ?? "LAWAN"}`;
  const turnHint =
    room.status === "finished"
      ? "Operasi sudah berakhir."
      : !currentPlayer
        ? "Sesi browser ini tidak cocok dengan pemain di room. Kembali ke command center."
        : !isMyTurn
          ? `Tunggu ${activePlayer?.name ?? "lawan"} menyelesaikan gilirannya.`
          : selectedUnit
            ? selectedUnit.ap > 0
                ? `Hijau: gerak maks. ${getMovementRange(selectedUnit.role)} hex. Merah: serang maks. ${getAttackRange(selectedUnit.role)} hex.`
              : `${selectedUnit.name} kehabisan AP. Pilih unit lain atau akhiri giliran.`
            : "Klik salah satu unitmu untuk memilih dan memberi perintah.";
  const selectionHint = !isMyTurn
    ? "PERINTAH TERSEDIA SAAT GILIRANMU"
    : selectedUnit
      ? selectedUnit.ap > 0
        ? "PILIH PETAK HIJAU / TARGET MERAH"
        : "UNIT INI KEHABISAN AP"
      : "KLIK UNITMU UNTUK MEMILIH";

  return (
    <main className="game-shell">
      <header className="topbar game-topbar">
        <button className="brand brand-button" onClick={onLeave}>
          <span className="brand-mark">W</span><span>WAR<span className="brand-light">ROOM</span></span>
        </button>
        <div className="game-room-title"><span className="live-dot" /> {room.name}<span className="mono">#{room.id}</span></div>
        <div className="game-header-actions">
          <button className="guide-trigger" onClick={onOpenGuide}>PANDUAN</button>
          <button className="exit-button" onClick={onLeave}>← COMMAND CENTER</button>
        </div>
      </header>

      {room.status === "waiting" ? (
        <section className="waiting-screen panel">
          <span className="eyebrow">ROOM OPEN · {room.players.length}/2 COMMANDERS</span>
          <div className="radar-pulse">⌖</div>
          <h1>Awaiting <em>opposition.</em></h1>
          <p>Keep this room open. The battlefield will deploy as soon as another commander joins.</p>
          <div className="waiting-player"><span className="player-dot blue" /> {currentPlayer?.name ?? room.players[0]?.name} <span>HOST</span></div>
          <div className="waiting-sync"><span className="live-dot" /> THIS ROOM SYNCS AUTOMATICALLY</div>
        </section>
      ) : (
        <div className="battle-layout">
          <section className="battle-main">
            <div className="battle-heading">
              <div>
                <span className="eyebrow">TACTICAL MAP / SECTOR 07</span>
                <h1>OPERATION <em>{room.name}</em></h1>
              </div>
              <div className="round-card"><span>ROUND</span><strong>{String(room.round).padStart(2, "0")}</strong><small>OF 12</small></div>
            </div>
            <div className={`turn-banner ${isMyTurn ? "your-turn" : ""}`}>
              <div className="turn-indicator"><span className="live-dot" /> {turnLabel}</div>
              <div className="turn-tip">{turnHint}</div>
            </div>
            <details className="gameplay-guide" open>
              <summary>
                <span className="guide-mark">?</span>
                <strong>PANDUAN CEPAT</strong>
                <span className="guide-summary">Cara memilih, bergerak, dan menyerang</span>
                <span className="guide-toggle">⌄</span>
              </summary>
              <div className="guide-steps">
                <div><b>01</b><p><strong>Pilih unitmu</strong><span>Klik token pasukanmu di peta. Setiap unit punya 2 AP per giliran.</span></p></div>
                <div><b>02</b><p><strong>Bergerak</strong><span>Klik hex kosong berbingkai hijau. Jarak gerak tergantung role; biaya: 1 AP.</span></p></div>
                <div><b>03</b><p><strong>Menyerang</strong><span>Klik unit lawan berbingkai merah. Ranger punya jarak 3; cover mengurangi damage.</span></p></div>
                <div><b>04</b><p><strong>Kuasai & bertahan</strong><span>Dekati ◇ lalu tekan CAPTURE. GUARD Sentinel memberi perlindungan lebih kuat.</span></p></div>
                <div className="guide-economy"><b>HQ</b><p><strong>Base & ekonomi</strong><span>Base ditandai ⌂. RECRUIT: 6 budget, muncul di sekitar base. END TURN memberi income dan skor sektor.</span></p></div>
              </div>
            </details>
            <div className="board-frame hex-board-frame">
              <div className={`hex-grid ${isMyTurn ? "" : "board-inactive"}`} role="grid" aria-label="Hexagonal battlefield">
                {room.tiles.map((tile) => {
                  const unit = room.units.find((item) => item.q === tile.q && item.r === tile.r);
                  const site = room.objectives.find((item) => item.q === tile.q && item.r === tile.r);
                  const base = room.bases.find((item) => item.q === tile.q && item.r === tile.r);
                  const isCover = tile.terrain === "cover" || isCoverHex(tile.q, tile.r);
                  const distance = selectedUnit ? hexDistance(selectedUnit, tile) : 0;
                  const canMove = Boolean(
                    selectedUnit &&
                    selectedUnit.ap > 0 &&
                    !unit &&
                    !base &&
                    distance > 0 &&
                    distance <= getMovementRange(selectedUnit.role),
                  );
                  const canAttack = Boolean(
                    selectedUnit &&
                    selectedUnit.ap > 0 &&
                    unit &&
                    unit.ownerId !== playerId &&
                    distance > 0 &&
                    distance <= getAttackRange(selectedUnit.role),
                  );
                  const selected = unit?.id === selectedUnitId;
                  const owner = room.players.find((player) => player.id === unit?.ownerId);
                  const siteOwner = room.players.find((player) => player.id === site?.ownerId);
                  const baseOwner = room.players.find((player) => player.id === base?.ownerId);
                  const xFactor = Math.sqrt(3) * (tile.q + tile.r / 2);
                  const yFactor = 1.5 * tile.r;
                  const hexWidthSpan = 2 * Math.sqrt(3) * HEX_RADIUS + Math.sqrt(3);
                  const hexHeightSpan = 3 * HEX_RADIUS + 2;
                  const cellTitle = unit
                    ? unit.ownerId === playerId
                      ? `${unit.name} / ${unit.role}: ${unit.hp} HP, ${unit.ap} AP. Klik untuk memilih.`
                      : canAttack
                        ? `Serang ${unit.name} · ${getAttackRange(selectedUnit?.role ?? "vanguard")} hex`
                        : `Lawan: ${unit.name}`
                    : base
                      ? `Base ${baseOwner?.name ?? "lawan"} · area rekrutmen`
                      : canMove
                        ? `Gerak ${distance} hex · 1 AP`
                        : site
                          ? "Sektor strategis · dekati lalu tekan CAPTURE"
                          : isCover
                            ? "Cover · mengurangi damage masuk 1"
                            : "";
                  return (
                    <button
                      key={`${tile.q},${tile.r}`}
                      className={[
                        "hex-cell",
                        tile.terrain === "cover" ? "terrain-cover" : "",
                        selected ? "cell-selected" : "",
                        canMove ? "cell-move-range" : "",
                        canAttack ? "cell-attack-range" : "",
                        base ? `tile-base ${baseOwner ? playerColor(baseOwner) : "neutral"}` : "",
                      ].filter(Boolean).join(" ")}
                      style={{
                        left: `${((xFactor + hexWidthSpan / 2) / hexWidthSpan) * 100}%`,
                        top: `${((yFactor + hexHeightSpan / 2) / hexHeightSpan) * 100}%`,
                      }}
                      role="gridcell"
                      aria-label={`Hex q${tile.q} r${tile.r}${unit ? `, ${unit.name}` : ""}${site ? ", sektor" : ""}${base ? ", base" : ""}${isCover ? ", cover" : ""}`}
                      title={cellTitle}
                      onClick={() => onCellClick(tile.q, tile.r)}
                    >
                      {isCover && <span className="cover-mark">▧</span>}
                      {base && <span className="base-marker">⌂</span>}
                      {base && <span className="base-label">BASE</span>}
                      {site && <span className={`site-marker ${siteOwner ? `owned-${playerColor(siteOwner)}` : ""}`}>◇</span>}
                      {site && <span className="site-label">S{site.id.split("-")[1]}</span>}
                      {unit && (
                        <span className={`unit-token ${playerColor(owner)} ${selected ? "selected" : ""} role-${unit.role}`}>
                          <span className="unit-initial">{unit.role[0].toUpperCase()}</span>
                          <span className="unit-health">{unit.hp}</span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="map-legend">
                <span><i className={`legend-unit ${playerColor(currentPlayer)}`} /> PASUKANMU</span>
                <span><i className={`legend-unit ${playerColor(enemy)}`} /> LAWAN</span>
                <span><i className="legend-base">⌂</i> BASE</span>
                <span><i className="legend-cover">▧</i> COVER · −1 DAMAGE</span>
                <span><i className="legend-site">◇</i> SEKTOR</span>
              </div>
            </div>
            <div className="action-bar">
              <div className="selected-info">
                {selectedUnit ? (
                  <>
                    <span className={`unit-avatar ${playerColor(currentPlayer)}`}>{selectedUnit.name[0]}</span>
                    <div><strong>{selectedUnit.name} · {selectedUnit.role.toUpperCase()}</strong><span>{selectedUnit.hp}/{selectedUnit.role === "sentinel" ? 4 : 3} HP · {selectedUnit.ap}/2 AP</span></div>
                  </>
                ) : <span className="selection-hint">{selectionHint}</span>}
              </div>
              <div className="action-buttons">
                <button className="action-button" disabled={!isMyTurn || busy || !captureTarget || !selectedUnit?.ap} onClick={() => selectedUnit && captureTarget && onAction({ type: "capture", unitId: selectedUnit.id, objectiveId: captureTarget.id })}>
                  <span>◇</span> CAPTURE
                </button>
                <button className="action-button" disabled={!isMyTurn || busy || !selectedUnit?.ap} onClick={() => selectedUnit && onAction({ type: "guard", unitId: selectedUnit.id })}>
                  <span>⬡</span> GUARD
                </button>
                <button className="action-button recruit-button" disabled={!isMyTurn || busy || (currentPlayer?.budget ?? 0) < 6} onClick={() => onAction({ type: "recruit" })}>
                  <span>＋</span> RECRUIT <b>6</b>
                </button>
                <button className="end-turn-button" disabled={!isMyTurn || busy || room.status === "finished"} onClick={() => onAction({ type: "end_turn" })}>
                  END TURN <span>→</span>
                </button>
              </div>
            </div>
            {error && <div className="toast error-toast game-error" role="alert">{error}</div>}
          </section>

          <aside className="intel-panel">
            <div className="intel-heading"><span className="eyebrow">COMMAND INTEL</span><span className="signal">● LIVE</span></div>
            <article className="commander-card">
              <div className={`commander-avatar ${playerColor(currentPlayer)}`}>{currentPlayer?.name.slice(0, 1).toUpperCase() ?? "?"}</div>
              <div className="commander-name"><span>YOUR COMMAND</span><strong>{currentPlayer?.name ?? "Commander"}</strong></div>
              <div className="commander-side blue-text">01</div>
              <div className="commander-metrics"><span><b>{currentPlayer?.score ?? 0}</b> SCORE</span><span><b>{currentPlayer?.budget ?? 0}</b> BUDGET</span><span><b>{ownUnits.length}</b> UNITS</span></div>
              <div className="score-track"><i style={{ width: `${Math.min(100, (currentPlayer?.score ?? 0) * 10)}%` }} /></div>
            </article>
            <article className="commander-card enemy-card">
              <div className={`commander-avatar ${playerColor(enemy)}`}>{enemy?.name.slice(0, 1).toUpperCase() ?? "?"}</div>
              <div className="commander-name"><span>OPPOSING COMMAND</span><strong>{enemy?.name ?? "Awaiting player"}</strong></div>
              <div className="commander-side red-text">02</div>
              <div className="commander-metrics"><span><b>{enemy?.score ?? 0}</b> SCORE</span><span><b>{enemy?.budget ?? 0}</b> BUDGET</span><span><b>{enemyUnits.length}</b> UNITS</span></div>
              <div className="score-track red-track"><i style={{ width: `${Math.min(100, (enemy?.score ?? 0) * 10)}%` }} /></div>
            </article>
            <div className="intel-section">
              <div className="intel-section-title">SECTOR CONTROL <span>{ownedSites}/4</span></div>
              <div className="sector-list">
                {room.objectives.map((site, index) => {
                  const owner = room.players.find((player) => player.id === site.ownerId);
                  return <div className="sector-row" key={site.id}><span className={`sector-diamond ${owner ? playerColor(owner) : ""}`}>◇</span><span>SECTOR {String(index + 1).padStart(2, "0")}</span><b>{owner?.id === playerId ? "YOU" : owner?.name.toUpperCase() ?? "NEUTRAL"}</b></div>;
                })}
              </div>
            </div>
            <div className="intel-section log-section">
              <div className="intel-section-title">COMMS LOG <span>RECENT</span></div>
              <div className="comms-log">
                {room.log.slice(0, 7).map((line, index) => <div className="log-line" key={`${line}-${index}`}><i />{line}</div>)}
              </div>
            </div>
            {room.status === "finished" && (
              <div className="victory-banner">
                <span className="eyebrow">OPERATION COMPLETE</span>
                <strong>{room.winnerId === playerId ? "VICTORY" : "DEFEAT"}</strong>
                <span>{room.players.find((player) => player.id === room.winnerId)?.name} secured the operation.</span>
              </div>
            )}
            <div className="economy-tip"><span>↗</span><div><b>FIELD INTEL</b><p>Capture sectors to gain +2 budget and +1 score at the end of your turn.</p></div></div>
          </aside>
        </div>
      )}
    </main>
  );
}

function GameGuideModal({ onClose }: { onClose: () => void }) {
  const roles: Array<{ role: UnitRole; title: string; stats: string; skill: string }> = [
    { role: "vanguard", title: "Vanguard", stats: "3 HP · gerak 3 · serang 2", skill: "+1 damage saat menyerang dari hex bersebelahan." },
    { role: "ranger", title: "Ranger", stats: "3 HP · gerak 3 · serang 3", skill: "Jangkauan serang terjauh; efektif menjaga sektor dari jarak aman." },
    { role: "sentinel", title: "Sentinel", stats: "4 HP · gerak 2 · serang 2", skill: "GUARD mengurangi 2 damage serangan berikutnya, bukan 1." },
  ];

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div className="guide-modal-backdrop">
      <section className="guide-modal" role="dialog" aria-modal="true" aria-labelledby="guide-modal-title">
        <header className="guide-modal-header">
          <div><span className="eyebrow">WARROOM FIELD MANUAL</span><h2 id="guide-modal-title">Panduan <em>Operasi</em></h2></div>
          <button className="guide-modal-close" onClick={onClose} aria-label="Tutup panduan">×</button>
        </header>
        <div className="guide-modal-content">
          <section className="guide-modal-section">
            <h3>Tujuan & kemenangan</h3>
            <p>Kuasai sektor dan kumpulkan <strong>10 skor</strong>, atau habisi seluruh unit lawan. Jika mencapai akhir ronde 12, skor tertinggi menang; budget menjadi pemecah seri.</p>
          </section>
          <section className="guide-modal-section">
            <h3>Unit & keahlian</h3>
            <div className="role-cards">
              {roles.map(({ role, title, stats, skill }) => (
                <article className={`role-card role-card-${role}`} key={role}>
                  <div className="role-card-heading"><span>{title}</span><b>{role.toUpperCase()}</b></div>
                  <small>{stats}</small>
                  <p>{skill}</p>
                </article>
              ))}
            </div>
          </section>
          <section className="guide-modal-section">
            <h3>Hex, perintah & AP</h3>
            <p>Peta radius 4 berisi 61 hex. Jarak mengikuti langkah hex terpendek. Pilih unitmu, lalu gunakan petak hijau untuk bergerak atau target merah untuk menyerang. Setiap unit mendapat <strong>2 AP</strong> per giliran; gerak, serang, CAPTURE, dan GUARD masing-masing memakai 1 AP.</p>
          </section>
          <section className="guide-modal-section guide-modal-grid">
            <div><h3>Cover & pertahanan</h3><p>Cover mengurangi 1 damage. GUARD mengurangi damage masuk berikutnya (Sentinel: 2), lalu perlindungan habis.</p></div>
            <div><h3>Sektor & ekonomi</h3><p>Berada di hex samping ◇ untuk CAPTURE. Setiap akhir giliran, tiap sektor milikmu memberi +1 skor dan +2 budget; semua pemain mendapat +3 budget dasar.</p></div>
          </section>
          <section className="guide-modal-section">
            <h3>Base & rekrutmen</h3>
            <p>Base ⌂ adalah titik deploy dan hex-nya tidak bisa ditempati unit. RECRUIT memakai 6 budget, menempatkan Vanguard di hex kosong sekitar base, dan unit baru siap beraksi pada giliran berikutnya. Maksimum 6 unit per pemain. Join room dari lobby untuk bermain online bersama pemain lain.</p>
          </section>
        </div>
        <footer className="guide-modal-footer"><span>PLAN · ADAPT · DOMINATE</span><button className="primary-button" onClick={onClose}>MENGERTI <span>→</span></button></footer>
      </section>
    </div>
  );
}
