
import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/router'
import { supabase } from '../lib/supabase'
import { Room, RoomEvent } from 'livekit-client'

export default function Streams() {
  const router = useRouter()

  const [user, setUser] = useState(null)
  const [streams, setStreams] = useState([])
  const [title, setTitle] = useState('')
  const [loading, setLoading] = useState(true)
  const [starting, setStarting] = useState(false)
  const [isLive, setIsLive] = useState(false)
  const [error, setError] = useState('')
  const [cameraEnabled, setCameraEnabled] = useState(true)
  const [micEnabled, setMicEnabled] = useState(true)

  // Viewer
  const [watchingStream, setWatchingStream] = useState(null)
  const [connectingViewer, setConnectingViewer] = useState(false)

  const roomRef = useRef(null)
  const streamIdRef = useRef(null)
  const videoRef = useRef(null)

  const viewerRoomRef = useRef(null)
  const viewerVideoRef = useRef(null)
  const viewerAudioRef = useRef(null)

  // =========================================
  // USER
  // =========================================

  useEffect(() => {
    let active = true

    const loadUser = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (!active) return

      setUser(session?.user || null)
      setLoading(false)
    }

    loadUser()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) {
        setUser(session?.user || null)
      }
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  // =========================================
  // API REQUEST
  // =========================================

  const apiRequest = async (url, body) => {
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession()

    if (sessionError || !session?.access_token) {
      throw new Error('Необходимо войти в аккаунт')
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify(body),
    })

    const result = await response.json()

    if (!response.ok) {
      throw new Error(result.error || 'Ошибка серверного запроса')
    }

    return result
  }

  // =========================================
  // LOAD STREAMS
  // =========================================

  const loadStreams = useCallback(async () => {
    const { data, error } = await supabase
      .from('live_streams')
      .select('id, host_id, title, started_at')
      .eq('status', 'live')
      .eq('access_type', 'public')
      .order('started_at', { ascending: false })

    if (error) {
      console.error('Streams loading error:', error)
      return
    }

    setStreams(data || [])
  }, [])

  useEffect(() => {
    loadStreams()

    const channel = supabase
      .channel('public-live-streams')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'live_streams',
        },
        () => loadStreams()
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [loadStreams])

  // =========================================
  // LOCAL VIDEO
  // =========================================

  const attachLocalVideo = useCallback(() => {
    const room = roomRef.current
    const video = videoRef.current

    if (!room || !video) return

    for (const publication of room.localParticipant.videoTrackPublications.values()) {
      if (publication.track) {
        publication.track.attach(video)
      }
    }
  }, [])

  // =========================================
  // START STREAM
  // =========================================

  const startStream = async () => {
    if (!user) {
      router.push('/login')
      return
    }

    const streamTitle = title.trim()

    if (streamTitle.length < 3) {
      setError('Название должно содержать минимум 3 символа')
      return
    }

    setStarting(true)
    setError('')

    let room = null
    let createdStreamId = null

    try {
      const startResult = await apiRequest('/api/livekit/start', {
        title: streamTitle,
      })

      const stream = startResult.stream

      if (!stream?.id) {
        throw new Error('Сервер не вернул ID трансляции')
      }

      createdStreamId = stream.id
      streamIdRef.current = stream.id

      const tokenData = await apiRequest('/api/livekit/token', {
        streamId: stream.id,
      })

      if (!tokenData.token || !tokenData.serverUrl) {
        throw new Error('Не удалось получить данные LiveKit')
      }

      room = new Room({
        adaptiveStream: true,
        dynacast: true,
      })

      room.on(RoomEvent.TrackSubscribed, () => {
        attachLocalVideo()
      })

      room.on(RoomEvent.LocalTrackPublished, () => {
        attachLocalVideo()
      })

      room.on(RoomEvent.Disconnected, () => {
        setIsLive(false)
        setCameraEnabled(false)
        setMicEnabled(false)
      })

      roomRef.current = room

      await room.connect(tokenData.serverUrl, tokenData.token)

      await room.localParticipant.setCameraEnabled(true)
      await room.localParticipant.setMicrophoneEnabled(true)

      await apiRequest('/api/livekit/activate', {
        streamId: stream.id,
      })

      setIsLive(true)
      setCameraEnabled(true)
      setMicEnabled(true)
      setTitle('')

      attachLocalVideo()

      setTimeout(attachLocalVideo, 500)

      await loadStreams()
    } catch (err) {
      console.error('Start stream error:', err)

      if (room) {
        room.disconnect()
      }

      roomRef.current = null
      streamIdRef.current = null

      setIsLive(false)

      // Освобождаем запись, если запуск не удался
      if (createdStreamId) {
        try {
          await apiRequest('/api/livekit/end', {
            streamId: createdStreamId,
          })
        } catch (cleanupError) {
          console.error('Stream cleanup error:', cleanupError)
        }
      }

      setError(err.message || 'Не удалось запустить трансляцию')
      await loadStreams()
    } finally {
      setStarting(false)
    }
  }

  // =========================================
  // CAMERA
  // =========================================

  const toggleCamera = async () => {
    const room = roomRef.current
    if (!room) return

    try {
      const next = !cameraEnabled

      await room.localParticipant.setCameraEnabled(next)
      setCameraEnabled(next)

      if (next) {
        setTimeout(attachLocalVideo, 300)
      } else if (videoRef.current) {
        videoRef.current.srcObject = null
      }
    } catch (err) {
      console.error('Camera error:', err)
      setError('Не удалось переключить камеру')
    }
  }

  // =========================================
  // MICROPHONE
  // =========================================

  const toggleMicrophone = async () => {
    const room = roomRef.current
    if (!room) return

    try {
      const next = !micEnabled

      await room.localParticipant.setMicrophoneEnabled(next)
      setMicEnabled(next)
    } catch (err) {
      console.error('Microphone error:', err)
      setError('Не удалось переключить микрофон')
    }
  }

  // =========================================
  // END STREAM
  // =========================================

  const endStream = async () => {
    const room = roomRef.current
    const streamId = streamIdRef.current

    setError('')

    try {
      if (!streamId) {
        throw new Error('Не найден ID трансляции')
      }

      await apiRequest('/api/livekit/end', {
        streamId,
      })

      if (room) {
        room.disconnect()
      }

      roomRef.current = null
      streamIdRef.current = null

      setIsLive(false)
      setCameraEnabled(true)
      setMicEnabled(true)

      await loadStreams()
    } catch (err) {
      console.error('End stream error:', err)
      setError(err.message || 'Не удалось завершить трансляцию')
    }
  }

  // =========================================
  // VIEWER: ATTACH REMOTE TRACKS
  // =========================================

  const attachViewerTrack = (track) => {
    if (track.kind === 'video' && viewerVideoRef.current) {
      track.attach(viewerVideoRef.current)
    }

    if (track.kind === 'audio' && viewerAudioRef.current) {
      track.attach(viewerAudioRef.current)
    }
  }

  // =========================================
  // VIEWER: WATCH STREAM
  // =========================================

  const watchStream = async (stream) => {
    if (!user) {
      router.push('/login')
      return
    }

    if (stream.host_id === user.id) {
      setError('Нельзя смотреть собственный эфир через режим зрителя')
      return
    }

    if (viewerRoomRef.current || connectingViewer) return

    setConnectingViewer(true)
    setError('')

    let room = null

    try {
      const tokenData = await apiRequest('/api/livekit/token', {
        streamId: stream.id,
      })

      if (!tokenData.token || !tokenData.serverUrl) {
        throw new Error('Не удалось получить данные для просмотра')
      }

      room = new Room({
        adaptiveStream: true,
        dynacast: true,
      })

      room.on(
        RoomEvent.TrackSubscribed,
        (track) => {
          attachViewerTrack(track)
        }
      )

      room.on(
        RoomEvent.TrackUnsubscribed,
        (track) => {
          track.detach()
        }
      )

      room.on(RoomEvent.Disconnected, () => {
        setWatchingStream(null)
        viewerRoomRef.current = null
      })

      viewerRoomRef.current = room

      await room.connect(tokenData.serverUrl, tokenData.token)

      // Подключаем уже опубликованные дорожки, если они есть
      for (const participant of room.remoteParticipants.values()) {
        for (const publication of participant.trackPublications.values()) {
          if (publication.track) {
            attachViewerTrack(publication.track)
          }
        }
      }

      setWatchingStream(stream)
    } catch (err) {
      console.error('Viewer connection error:', err)

      if (room) {
        room.disconnect()
      }

      viewerRoomRef.current = null
      setWatchingStream(null)

      setError(err.message || 'Не удалось подключиться к трансляции')
    } finally {
      setConnectingViewer(false)
    }
  }

  // =========================================
  // VIEWER: STOP WATCHING
  // =========================================

  const stopWatching = () => {
    if (viewerRoomRef.current) {
      viewerRoomRef.current.disconnect()
      viewerRoomRef.current = null
    }

    if (viewerVideoRef.current) {
      viewerVideoRef.current.srcObject = null
    }

    if (viewerAudioRef.current) {
      viewerAudioRef.current.srcObject = null
    }

    setWatchingStream(null)
    setError('')
  }

  // =========================================
  // CLEANUP
  // =========================================

  useEffect(() => {
    return () => {
      if (roomRef.current) {
        roomRef.current.disconnect()
        roomRef.current = null
      }

      if (viewerRoomRef.current) {
        viewerRoomRef.current.disconnect()
        viewerRoomRef.current = null
      }
    }
  }, [])

  // =========================================
  // RENDER
  // =========================================

  if (loading) {
    return (
      <main className="streams-page">
        <div className="streams-loading">Загрузка...</div>
      </main>
    )
  }

  return (
    <main className="streams-page">

      <header className="streams-header">
        <div>
          <div className="streams-eyebrow">GOLDA LIVE</div>
          <h1>Прямые трансляции</h1>
          <p>Смотри эфиры авторов и запускай собственные.</p>
        </div>

        <div className="streams-live-indicator">
          <span />
          LIVE
        </div>
      </header>

      {error && (
        <div className="streams-error">
          {error}
        </div>
      )}

      {/* HOST PANEL */}

      {!isLive ? (
        <section className="streams-create-card">
          <div className="streams-create-info">
            <div className="streams-create-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                <rect x="3" y="6" width="18" height="13" rx="3" />
                <path d="M10 10l5 2.5-5 2.5v-5z" />
              </svg>
            </div>

            <div>
              <h2>Начни свой эфир</h2>
              <p>Подключи камеру и общайся со своей аудиторией.</p>
            </div>
          </div>

          <label htmlFor="stream-title">Название трансляции</label>

          <input
            id="stream-title"
            type="text"
            maxLength={100}
            placeholder="Например: Общаемся в прямом эфире"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />

          <button
            className="streams-start-button"
            onClick={startStream}
            disabled={starting || !user}
          >
            {starting
              ? 'Подключение...'
              : !user
                ? 'Войдите, чтобы начать эфир'
                : 'Запустить стрим'}
          </button>

          {!user && (
            <p className="streams-hint">
              Для запуска трансляции необходимо войти в аккаунт.
            </p>
          )}
        </section>
      ) : (
        <section className="streams-broadcast-card">
          <div className="streams-broadcast-header">
            <div>
              <span className="streams-live-tag">● В ЭФИРЕ</span>
              <h2>Твоя трансляция</h2>
            </div>

            <span className="streams-host-label">Ведущий</span>
          </div>

          <div className="streams-video-wrapper">
            <video ref={videoRef} autoPlay muted playsInline />

            {!cameraEnabled && (
              <div className="streams-camera-off">
                Камера выключена
              </div>
            )}
          </div>

          <div className="streams-controls">
            <button
              onClick={toggleMicrophone}
              className={!micEnabled ? 'disabled' : ''}
            >
              {micEnabled ? 'Микрофон включён' : 'Микрофон выключен'}
            </button>

            <button
              onClick={toggleCamera}
              className={!cameraEnabled ? 'disabled' : ''}
            >
              {cameraEnabled ? 'Камера включена' : 'Камера выключена'}
            </button>

            <button
              className="streams-end-button"
              onClick={endStream}
            >
              Завершить эфир
            </button>
          </div>

          <p className="streams-hint">
            Не закрывай страницу, пока идёт трансляция.
          </p>
        </section>
      )}

      {/* VIEWER PLAYER */}

      {watchingStream && (
        <section className="streams-broadcast-card streams-viewer-card">
          <div className="streams-broadcast-header">
            <div>
              <span className="streams-live-tag">● LIVE</span>
              <h2>{watchingStream.title}</h2>
            </div>

            <span className="streams-host-label">Просмотр</span>
          </div>

          <div className="streams-video-wrapper">
            <video
              ref={viewerVideoRef}
              autoPlay
              playsInline
              controls
            />
          </div>

          <audio
            ref={viewerAudioRef}
            autoPlay
            controls
            className="streams-viewer-audio"
          />

          <div className="streams-controls">
            <button
              className="streams-end-button"
              onClick={stopWatching}
            >
              Отключиться от эфира
            </button>
          </div>
        </section>
      )}

      {/* STREAM LIST */}

      <section className="streams-list-section">
        <div className="streams-section-heading">
          <div>
            <h2>Активные эфиры</h2>
            <p>Публичные трансляции авторов Golda</p>
          </div>

          <span>{streams.length}</span>
        </div>

        {streams.length === 0 ? (
          <div className="streams-empty">
            <div className="streams-empty-icon">◉</div>
            <h3>Пока нет активных эфиров</h3>
            <p>Здесь появятся трансляции авторов Golda.</p>
          </div>
        ) : (
          <div className="streams-grid">
            {streams.map((stream) => (
              <article
                key={stream.id}
                className="streams-list-card"
              >
                <div className="streams-list-preview">
                  <span className="streams-live-tag">● LIVE</span>
                  <span className="streams-play-icon">▶</span>
                </div>

                <div className="streams-list-info">
                  <h3>{stream.title}</h3>

                  <p>
                    Начало:{' '}
                    {stream.started_at
                      ? new Date(stream.started_at).toLocaleString()
                      : 'Не указано'}
                  </p>

                  <span>
                    Автор: {stream.host_id.slice(0, 8)}
                  </span>

                  <button
                    className="streams-watch-button"
                    onClick={() => watchStream(stream)}
                    disabled={
                      connectingViewer ||
                      Boolean(watchingStream) ||
                      stream.host_id === user?.id
                    }
                  >
                    {stream.host_id === user?.id
                      ? 'Ваш эфир'
                      : watchingStream?.id === stream.id
                        ? 'Вы смотрите этот эфир'
                        : connectingViewer
                          ? 'Подключение...'
                          : 'Смотреть эфир'}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <style jsx>{`
        .streams-page {
          width: 100%;
          max-width: 1100px;
          min-height: 100vh;
          margin: 0 auto;
          padding: 38px 30px 100px;
          color: var(--text-main);
        }

        .streams-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 20px;
          margin-bottom: 30px;
        }

        .streams-eyebrow {
          color: var(--blue);
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 2px;
          margin-bottom: 10px;
        }

        .streams-header h1 {
          font-size: clamp(25px, 4vw, 34px);
          margin: 0 0 8px;
        }

        .streams-header p,
        .streams-create-info p,
        .streams-section-heading p {
          color: var(--text-secondary);
          margin: 0;
          font-size: 14px;
        }

        .streams-live-indicator {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 9px 13px;
          border: 1px solid var(--border);
          border-radius: 30px;
          font-size: 11px;
          font-weight: 800;
        }

        .streams-live-indicator span {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #e34d60;
        }

        .streams-create-card,
        .streams-broadcast-card {
          padding: 25px;
          border: 1px solid var(--border);
          border-radius: 22px;
          background: var(--bg-card);
          box-shadow: var(--glass-shadow);
          margin-bottom: 38px;
        }

        .streams-create-info {
          display: flex;
          align-items: center;
          gap: 15px;
          margin-bottom: 25px;
        }

        .streams-create-icon {
          width: 52px;
          height: 52px;
          display: grid;
          place-items: center;
          border-radius: 16px;
          background: var(--blue-soft);
          color: var(--blue);
          flex-shrink: 0;
        }

        .streams-create-icon svg {
          width: 26px;
          height: 26px;
        }

        .streams-create-info h2,
        .streams-broadcast-header h2 {
          margin: 0 0 6px;
          font-size: 19px;
        }

        .streams-create-card label {
          display: block;
          font-size: 13px;
          font-weight: 600;
          margin-bottom: 9px;
        }

        .streams-create-card input {
          width: 100%;
          height: 48px;
          padding: 0 15px;
          border: 1px solid var(--border);
          border-radius: 12px;
          background: var(--bg-secondary);
          color: var(--text-main);
          outline: none;
          font: inherit;
          margin-bottom: 15px;
        }

        .streams-create-card input:focus {
          border-color: var(--blue);
        }

        .streams-start-button,
        .streams-end-button {
          min-height: 46px;
          padding: 0 22px;
          border: 0;
          border-radius: 12px;
          background: var(--blue);
          color: #080910;
          font-weight: 800;
          cursor: pointer;
        }

        .streams-start-button:disabled,
        .streams-watch-button:disabled {
          opacity: .5;
          cursor: not-allowed;
        }

        .streams-broadcast-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 18px;
        }

        .streams-live-tag {
          display: inline-block;
          color: #ed6878;
          font-size: 11px;
          font-weight: 800;
          margin-bottom: 8px;
        }

        .streams-host-label {
          color: var(--text-secondary);
          font-size: 12px;
        }

        .streams-video-wrapper {
          position: relative;
          width: 100%;
          aspect-ratio: 16 / 9;
          background: #05060a;
          border-radius: 15px;
          overflow: hidden;
        }

        .streams-video-wrapper video {
          width: 100%;
          height: 100%;
          object-fit: contain;
        }

        .streams-camera-off {
          position: absolute;
          inset: 0;
          display: grid;
          place-items: center;
          color: white;
          background: #11131b;
        }

        .streams-controls {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          margin-top: 18px;
        }

        .streams-controls button {
          padding: 12px 15px;
          border-radius: 11px;
          border: 1px solid var(--border);
          background: var(--bg-secondary);
          color: var(--text-main);
          cursor: pointer;
        }

        .streams-controls button.disabled {
          color: #ed6878;
          border-color: rgba(237, 104, 120, .4);
        }

        .streams-controls .streams-end-button {
          background: #c83e50;
          color: white;
          border: none;
        }

        .streams-hint {
          color: var(--text-muted);
          font-size: 12px;
          margin: 13px 0 0;
        }

        .streams-section-heading {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 18px;
        }

        .streams-section-heading h2 {
          font-size: 21px;
          margin: 0 0 6px;
        }

        .streams-section-heading > span {
          padding: 7px 12px;
          border-radius: 20px;
          background: var(--blue-soft);
          color: var(--blue);
        }

        .streams-empty {
          padding: 45px 20px;
          text-align: center;
          border: 1px solid var(--border);
          border-radius: 18px;
          background: var(--bg-card);
        }

        .streams-empty-icon {
          color: var(--blue);
          font-size: 30px;
          margin-bottom: 12px;
        }

        .streams-empty h3 {
          font-size: 17px;
          margin: 0 0 8px;
        }

        .streams-empty p {
          color: var(--text-secondary);
          font-size: 13px;
          margin: 0;
        }

        .streams-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
          gap: 16px;
        }

        .streams-list-card {
          border: 1px solid var(--border);
          border-radius: 17px;
          overflow: hidden;
          background: var(--bg-card);
        }

        .streams-list-preview {
          aspect-ratio: 16 / 9;
          display: grid;
          place-items: center;
          background: #10131d;
          position: relative;
        }

        .streams-list-preview .streams-live-tag {
          position: absolute;
          top: 12px;
          left: 12px;
        }

        .streams-play-icon {
          color: var(--blue);
          font-size: 35px;
        }

        .streams-list-info {
          padding: 15px;
        }

        .streams-list-info h3 {
          margin: 0 0 8px;
          font-size: 15px;
        }

        .streams-list-info p,
        .streams-list-info span {
          display: block;
          color: var(--text-secondary);
          font-size: 11px;
          margin: 5px 0;
          overflow-wrap: anywhere;
        }

        .streams-watch-button {
          width: 100%;
          min-height: 42px;
          margin-top: 12px;
          border: 0;
          border-radius: 10px;
          background: var(--blue);
          color: #080910;
          font-weight: 800;
          cursor: pointer;
        }

        .streams-viewer-audio {
          width: 100%;
          margin-top: 12px;
        }

        .streams-error {
          padding: 13px 15px;
          border: 1px solid rgba(220, 80, 100, .35);
          background: rgba(220, 80, 100, .09);
          color: #ef8996;
          border-radius: 12px;
          margin-bottom: 20px;
          font-size: 13px;
        }

        .streams-loading {
          padding: 50px;
          text-align: center;
          color: var(--text-secondary);
        }

        @media (max-width: 700px) {
          .streams-page {
            padding: 25px 15px 110px;
          }

          .streams-header {
            flex-direction: column;
          }

          .streams-create-card,
          .streams-broadcast-card {
            padding: 17px;
            border-radius: 17px;
          }

          .streams-controls {
            display: grid;
            grid-template-columns: 1fr 1fr;
          }

          .streams-controls .streams-end-button {
            grid-column: 1 / -1;
          }

          .streams-start-button {
            width: 100%;
          }

          .streams-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </main>
  )
}
