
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

  const [watchingStream, setWatchingStream] = useState(null)
  const [connectingViewer, setConnectingViewer] = useState(false)
  const [viewerReady, setViewerReady] = useState(false)
  const [soundBlocked, setSoundBlocked] = useState(false)

  const roomRef = useRef(null)
  const streamIdRef = useRef(null)
  const videoRef = useRef(null)

  const viewerRoomRef = useRef(null)
  const viewerVideoRef = useRef(null)
  const viewerAudioRef = useRef(null)
  const pendingTracksRef = useRef(new Set())

  // =========================================
  // AUTH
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
      if (active) setUser(session?.user || null)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  // =========================================
  // API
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
  // STREAM LIST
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
        loadStreams
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [loadStreams])

  // =========================================
  // HOST VIDEO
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

      room.on(RoomEvent.LocalTrackPublished, attachLocalVideo)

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

      requestAnimationFrame(() => {
        attachLocalVideo()
      })

      await loadStreams()
    } catch (err) {
      console.error('Start stream error:', err)

      if (room) room.disconnect()

      roomRef.current = null
      streamIdRef.current = null

      setIsLive(false)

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

      await apiRequest('/api/livekit/end', { streamId })

      if (room) room.disconnect()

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
  // VIEWER TRACKS
  // =========================================

  const attachViewerTrack = useCallback((track) => {
    const element =
      track.kind === 'video'
        ? viewerVideoRef.current
        : track.kind === 'audio'
          ? viewerAudioRef.current
          : null

    if (!element) {
      pendingTracksRef.current.add(track)
      return
    }

    try {
      track.attach(element)

      if (track.kind === 'audio') {
        const playPromise = element.play()

        if (playPromise?.catch) {
          playPromise.catch(() => setSoundBlocked(true))
        }
      }
    } catch (err) {
      console.error('Track attach error:', err)
    }
  }, [])

  // После появления DOM подключаем уже полученные дорожки
  useEffect(() => {
    if (!watchingStream || !viewerRoomRef.current) return

    const room = viewerRoomRef.current

    const attachAllTracks = () => {
      for (const participant of room.remoteParticipants.values()) {
        for (const publication of participant.trackPublications.values()) {
          if (publication.track) {
            attachViewerTrack(publication.track)
          }
        }
      }

      for (const track of pendingTracksRef.current) {
        attachViewerTrack(track)
      }

      pendingTracksRef.current.clear()
      setViewerReady(true)
    }

    attachAllTracks()

    return () => {
      setViewerReady(false)
    }
  }, [watchingStream, attachViewerTrack])

  // =========================================
  // VIEWER: WATCH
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
    setSoundBlocked(false)
    setViewerReady(false)
    pendingTracksRef.current.clear()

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

      room.on(RoomEvent.TrackSubscribed, (track) => {
        attachViewerTrack(track)
      })

      room.on(RoomEvent.TrackUnsubscribed, (track) => {
        track.detach()
      })

      room.on(RoomEvent.Disconnected, () => {
        viewerRoomRef.current = null
        setWatchingStream(null)
        setViewerReady(false)
        pendingTracksRef.current.clear()
      })

      viewerRoomRef.current = room

      // Сначала показываем плеер, затем подключаемся.
      // Так video/audio элементы уже будут доступны при получении дорожек.
      setWatchingStream(stream)

      await room.connect(tokenData.serverUrl, tokenData.token)

      for (const participant of room.remoteParticipants.values()) {
        for (const publication of participant.trackPublications.values()) {
          if (publication.track) {
            attachViewerTrack(publication.track)
          }
        }
      }

      setViewerReady(true)
    } catch (err) {
      console.error('Viewer connection error:', err)

      if (room) room.disconnect()

      viewerRoomRef.current = null
      setWatchingStream(null)
      setViewerReady(false)

      setError(err.message || 'Не удалось подключиться к трансляции')
    } finally {
      setConnectingViewer(false)
    }
  }

  // =========================================
  // VIEWER: ENABLE SOUND
  // =========================================

  const enableSound = async () => {
    try {
      if (viewerAudioRef.current) {
        viewerAudioRef.current.muted = false
        await viewerAudioRef.current.play()
      }

      if (viewerVideoRef.current) {
        viewerVideoRef.current.muted = false
        await viewerVideoRef.current.play()
      }

      setSoundBlocked(false)
    } catch (err) {
      console.error('Audio playback error:', err)
      setSoundBlocked(true)
    }
  }

  // =========================================
  // VIEWER: STOP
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

    pendingTracksRef.current.clear()

    setWatchingStream(null)
    setViewerReady(false)
    setSoundBlocked(false)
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
        <div className="streams-loading">Загрузка трансляций...</div>
      </main>
    )
  }

  return (
    <main className="streams-page">

      <header className="streams-header">
        <div>
          <div className="streams-eyebrow">
            <span className="eyebrow-dot" />
            GOLDA LIVE
          </div>
          <h1>Прямые трансляции</h1>
          <p>Смотри эфиры авторов и запускай собственные.</p>
        </div>

        <div className="streams-live-indicator">
          <span />
          {streams.length} {streams.length === 1 ? 'эфир' : 'эфиров'}
        </div>
      </header>

      {error && (
        <div className="streams-error">
          <span>!</span>
          {error}
        </div>
      )}

      {/* HOST CREATE */}

      {!isLive ? (
        <section className="streams-create-card">
          <div className="streams-create-top">
            <div className="streams-create-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                <rect x="3" y="5" width="18" height="14" rx="3" />
                <path d="M10 9l5 3-5 3V9z" />
              </svg>
            </div>

            <div>
              <span className="streams-card-label">ДЛЯ АВТОРОВ</span>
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
                : 'Запустить трансляцию'}
            {!starting && user && <span>→</span>}
          </button>

          {!user && (
            <p className="streams-hint">
              Для запуска трансляции необходимо войти в аккаунт.
            </p>
          )}
        </section>
      ) : (
        <section className="streams-host-card">
          <div className="streams-host-heading">
            <div>
              <span className="streams-live-tag">
                <i /> В ЭФИРЕ
              </span>
              <h2>Твоя трансляция</h2>
            </div>
            <span className="streams-host-label">Ведущий</span>
          </div>

          <div className="streams-host-video">
            <video ref={videoRef} autoPlay muted playsInline />

            {!cameraEnabled && (
              <div className="streams-camera-off">
                <span>◉</span>
                Камера выключена
              </div>
            )}

            <span className="streams-player-live">
              <i /> LIVE
            </span>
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

            <button className="streams-end-button" onClick={endStream}>
              Завершить эфир
            </button>
          </div>

          <p className="streams-hint">
            Не закрывай страницу, пока идёт трансляция.
          </p>
        </section>
      )}

      {/* VIEWER */}

      {watchingStream && (
        <section className="streams-viewer-card">
          <div className="streams-viewer-player">
            <video
              ref={viewerVideoRef}
              autoPlay
              playsInline
              controls
              muted
            />

            {!viewerReady && (
              <div className="streams-player-loading">
                <div className="streams-spinner" />
                <span>Подключение к эфиру...</span>
              </div>
            )}

            <span className="streams-player-live">
              <i /> LIVE
            </span>
          </div>

          <audio
            ref={viewerAudioRef}
            autoPlay
            playsInline
            className="streams-hidden-audio"
          />

          <div className="streams-viewer-info">
            <div className="streams-card-label">СЕЙЧАС СМОТРИШЬ</div>
            <h2>{watchingStream.title}</h2>
            <p>Прямая трансляция автора Golda</p>

            {soundBlocked && (
              <button
                className="streams-sound-button"
                onClick={enableSound}
              >
                Включить звук
              </button>
            )}

            <button
              className="streams-end-button"
              onClick={stopWatching}
            >
              Отключиться от эфира
            </button>
          </div>
        </section>
      )}

      {/* ACTIVE STREAMS */}

      <section className="streams-list-section">
        <div className="streams-section-heading">
          <div>
            <div className="streams-card-label">СООБЩЕСТВО GOLDA</div>
            <h2>Активные эфиры</h2>
            <p>Публичные трансляции авторов Golda</p>
          </div>

          <div className="streams-count">
            <span>{streams.length}</span>
            онлайн
          </div>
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
              <article key={stream.id} className="streams-list-card">
                <div className="streams-list-preview">
                  <div className="streams-preview-orbit orbit-one" />
                  <div className="streams-preview-orbit orbit-two" />
                  <span className="streams-live-tag">
                    <i /> LIVE
                  </span>
                  <span className="streams-play-icon">▶</span>
                </div>

                <div className="streams-list-info">
                  <div className="streams-card-label">ПРЯМОЙ ЭФИР</div>
                  <h3>{stream.title}</h3>

                  <p className="streams-date">
                    {stream.started_at
                      ? new Date(stream.started_at).toLocaleString()
                      : 'Время не указано'}
                  </p>

                  <span className="streams-author">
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
                    {stream.host_id !== user?.id && !connectingViewer && <span>→</span>}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <style jsx>{`
        .streams-page {
          --stream-accent: var(--blue, #91a8f4);
          --stream-purple: #a78bfa;
          width: 100%;
          max-width: 1250px;
          min-height: 100vh;
          margin: 0 auto;
          padding: 34px 30px 100px;
          color: var(--text-main, #e0e3f2);
        }

        .streams-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 20px;
          margin-bottom: 30px;
        }

        .streams-eyebrow {
          display: flex;
          align-items: center;
          gap: 8px;
          color: var(--stream-purple);
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 2px;
          margin-bottom: 12px;
        }

        .eyebrow-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: var(--stream-purple);
          box-shadow: 0 0 12px var(--stream-purple);
        }

        .streams-header h1 {
          font-size: clamp(26px, 4vw, 36px);
          letter-spacing: -1px;
          margin: 0 0 8px;
        }

        .streams-header p,
        .streams-create-top p,
        .streams-section-heading p {
          color: var(--text-secondary, #999db2);
          margin: 0;
          font-size: 14px;
        }

        .streams-live-indicator,
        .streams-count {
          display: flex;
          align-items: center;
          gap: 9px;
          padding: 10px 15px;
          border: 1px solid var(--border, rgba(255,255,255,.09));
          border-radius: 30px;
          background: rgba(255,255,255,.025);
          color: var(--text-secondary, #999db2);
          font-size: 12px;
          white-space: nowrap;
        }

        .streams-live-indicator span {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #e34d60;
          box-shadow: 0 0 10px rgba(227,77,96,.7);
        }

        .streams-create-card,
        .streams-host-card,
        .streams-viewer-card {
          border: 1px solid var(--border, rgba(255,255,255,.09));
          border-radius: 24px;
          background:
            radial-gradient(ellipse at 90% 0%, rgba(139,92,246,.11), transparent 40%),
            var(--bg-card, #11131d);
          box-shadow: var(--glass-shadow, 0 15px 50px rgba(0,0,0,.2));
          margin-bottom: 42px;
          overflow: hidden;
        }

        .streams-create-card {
          padding: 28px;
        }

        .streams-create-top {
          display: flex;
          align-items: center;
          gap: 17px;
          margin-bottom: 27px;
        }

        .streams-create-icon {
          width: 58px;
          height: 58px;
          display: grid;
          place-items: center;
          flex-shrink: 0;
          border-radius: 18px;
          color: var(--stream-purple);
          background: rgba(139,92,246,.13);
          border: 1px solid rgba(139,92,246,.2);
        }

        .streams-create-icon svg {
          width: 29px;
          height: 29px;
        }

        .streams-card-label {
          display: block;
          color: var(--stream-purple);
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 1.6px;
          margin-bottom: 8px;
        }

        .streams-create-top h2,
        .streams-host-heading h2 {
          margin: 0 0 7px;
          font-size: 21px;
          letter-spacing: -.4px;
        }

        .streams-create-card label {
          display: block;
          font-size: 13px;
          font-weight: 700;
          margin-bottom: 10px;
        }

        .streams-create-card input {
          width: 100%;
          height: 51px;
          padding: 0 16px;
          border: 1px solid var(--border, rgba(255,255,255,.1));
          border-radius: 13px;
          background: var(--bg-secondary, #0c0e18);
          color: var(--text-main, #e0e3f2);
          outline: none;
          font: inherit;
          margin-bottom: 15px;
          transition: border-color .2s, box-shadow .2s;
        }

        .streams-create-card input:focus {
          border-color: var(--stream-purple);
          box-shadow: 0 0 0 3px rgba(139,92,246,.1);
        }

        .streams-start-button,
        .streams-watch-button,
        .streams-sound-button {
          min-height: 46px;
          padding: 0 21px;
          border: 0;
          border-radius: 12px;
          background: linear-gradient(110deg, #8261e8, #6888ed);
          color: white;
          font-weight: 750;
          cursor: pointer;
          transition: transform .2s, filter .2s, box-shadow .2s;
        }

        .streams-start-button:hover,
        .streams-watch-button:hover,
        .streams-sound-button:hover {
          filter: brightness(1.12);
          box-shadow: 0 7px 25px rgba(120,94,230,.22);
          transform: translateY(-1px);
        }

        .streams-start-button span,
        .streams-watch-button span {
          margin-left: 12px;
          font-size: 17px;
        }

        .streams-start-button:disabled,
        .streams-watch-button:disabled {
          opacity: .48;
          cursor: not-allowed;
          transform: none;
          box-shadow: none;
        }

        .streams-host-card {
          padding: 25px;
        }

        .streams-host-heading {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 18px;
        }

        .streams-host-label {
          color: var(--text-secondary, #999db2);
          font-size: 12px;
        }

        .streams-live-tag {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 6px 10px;
          border-radius: 7px;
          background: rgba(220,50,70,.13);
          color: #fa7180;
          font-size: 10px;
          font-weight: 850;
          letter-spacing: .5px;
          margin-bottom: 10px;
        }

        .streams-live-tag i,
        .streams-player-live i {
          width: 7px;
          height: 7px;
          display: inline-block;
          border-radius: 50%;
          background: #ed4256;
          box-shadow: 0 0 10px rgba(237,66,86,.65);
        }

        .streams-host-video,
        .streams-viewer-player {
          position: relative;
          width: 100%;
          aspect-ratio: 16 / 9;
          background: #03040a;
          border-radius: 17px;
          overflow: hidden;
        }

        .streams-host-video video,
        .streams-viewer-player video {
          display: block;
          width: 100%;
          height: 100%;
          object-fit: contain;
          background: #03040a;
        }

        .streams-camera-off {
          position: absolute;
          inset: 0;
          display: flex;
          flex-direction: column;
          justify-content: center;
          align-items: center;
          gap: 10px;
          color: #c9cbe0;
          background: #10121c;
          font-size: 14px;
        }

        .streams-camera-off span {
          font-size: 30px;
          color: var(--stream-purple);
        }

        .streams-player-live {
          position: absolute;
          top: 15px;
          left: 15px;
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 7px 11px;
          border-radius: 8px;
          background: rgba(150,25,40,.8);
          color: white;
          font-size: 11px;
          font-weight: 800;
          pointer-events: none;
        }

        .streams-controls {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          margin-top: 18px;
        }

        .streams-controls button {
          min-height: 43px;
          padding: 0 15px;
          border-radius: 11px;
          border: 1px solid var(--border, rgba(255,255,255,.1));
          background: var(--bg-secondary, #0c0e18);
          color: var(--text-main, #e0e3f2);
          cursor: pointer;
          font-weight: 600;
        }

        .streams-controls button.disabled {
          color: #ed6878;
          border-color: rgba(237,104,120,.4);
        }

        .streams-controls .streams-end-button,
        .streams-end-button {
          background: rgba(205,61,82,.13);
          border: 1px solid rgba(205,61,82,.3);
          color: #f27b8a;
        }

        .streams-hint {
          color: var(--text-muted, #777c91);
          font-size: 12px;
          margin: 13px 0 0;
        }

        /* VIEWER */

        .streams-viewer-card {
          display: grid;
          grid-template-columns: minmax(0, 1.8fr) minmax(230px, .7fr);
          gap: 0;
          padding: 17px;
          align-items: stretch;
        }

        .streams-viewer-player {
          min-height: 300px;
          border: 1px solid rgba(255,255,255,.08);
        }

        .streams-viewer-info {
          padding: 25px;
          display: flex;
          flex-direction: column;
          justify-content: center;
          align-items: flex-start;
          min-width: 0;
        }

        .streams-viewer-info h2 {
          font-size: 23px;
          line-height: 1.25;
          overflow-wrap: anywhere;
          margin: 0 0 10px;
        }

        .streams-viewer-info p {
          color: var(--text-secondary, #999db2);
          font-size: 13px;
          margin: 0 0 20px;
        }

        .streams-viewer-info .streams-end-button {
          min-height: 43px;
          width: 100%;
          border-radius: 11px;
          cursor: pointer;
          font-weight: 700;
        }

        .streams-sound-button {
          width: 100%;
          margin-bottom: 10px;
        }

        .streams-hidden-audio {
          display: none;
        }

        .streams-player-loading {
          position: absolute;
          inset: 0;
          z-index: 2;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 14px;
          background: rgba(5,6,12,.85);
          color: #d7d9ed;
          font-size: 13px;
          pointer-events: none;
        }

        .streams-spinner {
          width: 29px;
          height: 29px;
          border: 3px solid rgba(255,255,255,.15);
          border-top-color: var(--stream-purple);
          border-radius: 50%;
          animation: stream-spin .8s linear infinite;
        }

        @keyframes stream-spin {
          to { transform: rotate(360deg); }
        }

        /* STREAM LIST */

        .streams-list-section {
          margin-top: 42px;
        }

        .streams-section-heading {
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
          gap: 15px;
          margin-bottom: 20px;
        }

        .streams-section-heading h2 {
          font-size: 23px;
          letter-spacing: -.5px;
          margin: 0 0 7px;
        }

        .streams-count span {
          display: grid;
          place-items: center;
          min-width: 21px;
          height: 21px;
          padding: 0 5px;
          border-radius: 50%;
          background: #7757db;
          color: white;
          font-weight: 800;
        }

        .streams-empty {
          padding: 55px 20px;
          text-align: center;
          border: 1px solid var(--border, rgba(255,255,255,.09));
          border-radius: 20px;
          background: var(--bg-card, #11131d);
        }

        .streams-empty-icon {
          color: var(--stream-purple);
          font-size: 35px;
          margin-bottom: 14px;
        }

        .streams-empty h3 {
          font-size: 18px;
          margin: 0 0 8px;
        }

        .streams-empty p {
          color: var(--text-secondary, #999db2);
          font-size: 13px;
          margin: 0;
        }

        .streams-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
          gap: 17px;
        }

        .streams-list-card {
          border: 1px solid var(--border, rgba(255,255,255,.09));
          border-radius: 18px;
          overflow: hidden;
          background: var(--bg-card, #11131d);
          transition: transform .2s, border-color .2s, box-shadow .2s;
        }

        .streams-list-card:hover {
          transform: translateY(-3px);
          border-color: rgba(157,124,244,.4);
          box-shadow: 0 12px 30px rgba(0,0,0,.15);
        }

        .streams-list-preview {
          aspect-ratio: 16 / 9;
          display: grid;
          place-items: center;
          background:
            radial-gradient(ellipse at 50% 50%, rgba(111,75,224,.34), transparent 45%),
            linear-gradient(135deg, #111328, #080a14 70%);
          position: relative;
          overflow: hidden;
        }

        .streams-preview-orbit {
          position: absolute;
          width: 180px;
          height: 180px;
          border: 1px solid rgba(155,125,255,.25);
          border-radius: 50%;
          transform: rotate(-25deg) scaleY(.55);
          box-shadow: 0 0 35px rgba(139,92,246,.13);
        }

        .orbit-two {
          width: 240px;
          height: 240px;
          border-color: rgba(105,128,245,.16);
          transform: rotate(35deg) scaleY(.55);
        }

        .streams-list-preview .streams-live-tag {
          position: absolute;
          top: 12px;
          left: 12px;
          z-index: 1;
        }

        .streams-play-icon {
          position: relative;
          z-index: 1;
          display: grid;
          place-items: center;
          width: 48px;
          height: 48px;
          padding-left: 3px;
          border: 1px solid rgba(255,255,255,.2);
          border-radius: 50%;
          background: rgba(10,10,20,.5);
          color: white;
          font-size: 17px;
          backdrop-filter: blur(10px);
        }

        .streams-list-info {
          padding: 18px;
        }

        .streams-list-info h3 {
          font-size: 17px;
          margin: 0 0 10px;
          overflow-wrap: anywhere;
        }

        .streams-list-info .streams-date,
        .streams-list-info .streams-author {
          display: block;
          color: var(--text-secondary, #999db2);
          font-size: 11px;
          margin: 6px 0;
          overflow-wrap: anywhere;
        }

        .streams-watch-button {
          width: 100%;
          min-height: 44px;
          margin-top: 14px;
        }

        .streams-error {
          display: flex;
          align-items: center;
          gap: 11px;
          padding: 14px 16px;
          border: 1px solid rgba(220,80,100,.35);
          background: rgba(220,80,100,.09);
          color: #ef8996;
          border-radius: 13px;
          margin-bottom: 20px;
          font-size: 13px;
        }

        .streams-error span {
          display: grid;
          place-items: center;
          width: 21px;
          height: 21px;
          border-radius: 50%;
          background: rgba(220,80,100,.2);
          font-weight: 800;
          flex-shrink: 0;
        }

        .streams-loading {
          padding: 50px;
          text-align: center;
          color: var(--text-secondary, #999db2);
        }

        @media (max-width: 850px) {
          .streams-viewer-card {
            grid-template-columns: 1fr;
          }

          .streams-viewer-player {
            min-height: 0;
          }

          .streams-viewer-info {
            padding: 20px 8px 8px;
          }
        }

        @media (max-width: 700px) {
          .streams-page {
            padding: 25px 15px 110px;
          }

          .streams-header {
            align-items: flex-start;
            flex-direction: column;
          }

          .streams-create-card,
          .streams-host-card {
            padding: 18px;
            border-radius: 18px;
          }

          .streams-create-top {
            align-items: flex-start;
          }

          .streams-create-icon {
            width: 47px;
            height: 47px;
            border-radius: 14px;
          }

          .streams-start-button {
            width: 100%;
          }

          .streams-controls {
            display: grid;
            grid-template-columns: 1fr 1fr;
          }

          .streams-controls .streams-end-button {
            grid-column: 1 / -1;
          }

          .streams-grid {
            grid-template-columns: 1fr;
          }

          .streams-section-heading {
            align-items: flex-start;
          }

          .streams-viewer-card {
            padding: 10px;
            border-radius: 17px;
          }

          .streams-viewer-player {
            border-radius: 12px;
          }

          .streams-viewer-info {
            padding: 18px 7px 7px;
          }

          .streams-viewer-info h2 {
            font-size: 20px;
          }
        }
      `}</style>
    </main>
  )
}
