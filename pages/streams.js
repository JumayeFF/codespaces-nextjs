
import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/router'
import { supabase } from '../lib/supabase'
import { Room, RoomEvent } from 'livekit-client'

const CHAT_TOPIC = 'golda-chat'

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
  const [viewerPaused, setViewerPaused] = useState(false)

  const [viewerCount, setViewerCount] = useState(0)
  const [chatMessages, setChatMessages] = useState([])
  const [chatInput, setChatInput] = useState('')
  const [sendingMessage, setSendingMessage] = useState(false)
  const [chatOpen, setChatOpen] = useState(true)

  const roomRef = useRef(null)
  const streamIdRef = useRef(null)
  const videoRef = useRef(null)

  const viewerRoomRef = useRef(null)
  const viewerVideoRef = useRef(null)
  const viewerAudioRef = useRef(null)
  const chatEndRef = useRef(null)
  const pendingTracksRef = useRef(new Set())
  const viewerVideoTrackRef = useRef(null)

  // AUTH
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

  // API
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

  // STREAM LIST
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

  // CHAT
  const receiveChatMessage = useCallback((payload, participant, kind, topic) => {
    if (topic !== CHAT_TOPIC) return

    try {
      const decoded = new TextDecoder().decode(payload)
      const message = JSON.parse(decoded)

      if (
        message.type !== 'chat' ||
        typeof message.text !== 'string' ||
        !message.text.trim()
      ) {
        return
      }

      setChatMessages((previous) => {
        if (previous.some((item) => item.id === message.id)) {
          return previous
        }

        return [...previous, {
          id: message.id,
          text: message.text,
          sender: message.sender || participant?.identity || 'Пользователь',
          createdAt: message.createdAt || new Date().toISOString(),
          own: false,
        }].slice(-150)
      })
    } catch (err) {
      console.error('Chat message error:', err)
    }
  }, [])

  const sendChatMessage = async (event) => {
    event?.preventDefault()

    const text = chatInput.trim()
    if (!text || sendingMessage) return

    const room = roomRef.current || viewerRoomRef.current

    if (!room || room.state !== 'connected') {
      setError('Нет подключения к трансляции')
      return
    }

    if (!user) {
      router.push('/login')
      return
    }

    setSendingMessage(true)

    const message = {
      type: 'chat',
      id: `${user.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      text: text.slice(0, 500),
      sender: user.user_metadata?.username ||
        user.user_metadata?.display_name ||
        user.email?.split('@')[0] ||
        'Пользователь',
      createdAt: new Date().toISOString(),
    }

    try {
      const payload = new TextEncoder().encode(JSON.stringify(message))

      await room.localParticipant.publishData(payload, {
        reliable: true,
        topic: CHAT_TOPIC,
      })

      setChatMessages((previous) => [
        ...previous,
        { ...message, own: true },
      ].slice(-150))

      setChatInput('')
    } catch (err) {
      console.error('Send chat error:', err)
      setError('Не удалось отправить сообщение')
    } finally {
      setSendingMessage(false)
    }
  }

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatMessages])

  // VIEWER COUNT
  const updateHostViewerCount = useCallback(() => {
    const room = roomRef.current
    if (!room) return
    setViewerCount(room.remoteParticipants.size)
  }, [])

  const updateViewerViewerCount = useCallback(() => {
    const room = viewerRoomRef.current
    if (!room) return
    setViewerCount(Math.max(0, room.remoteParticipants.size - 1))
  }, [])

  // HOST VIDEO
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

  // START STREAM
  const startStream = async () => {
    if (!user) {
      router.push('/login')
      return
    }

    const streamTitle = title.trim()

    if (streamTitle.length < 3) {
      setError('Название трансляции должно содержать минимум 3 символа')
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
      room.on(RoomEvent.DataReceived, receiveChatMessage)
      room.on(RoomEvent.ParticipantConnected, updateHostViewerCount)
      room.on(RoomEvent.ParticipantDisconnected, updateHostViewerCount)

      room.on(RoomEvent.Disconnected, () => {
        setIsLive(false)
        setCameraEnabled(false)
        setMicEnabled(false)
        setViewerCount(0)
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
      setChatMessages([])
      setViewerCount(room.remoteParticipants.size)
      setChatOpen(true)

      requestAnimationFrame(attachLocalVideo)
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

  // CAMERA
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

  // MICROPHONE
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

  // END STREAM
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
      setViewerCount(0)
      setChatMessages([])

      await loadStreams()
    } catch (err) {
      console.error('End stream error:', err)
      setError(err.message || 'Не удалось завершить трансляцию')
    }
  }

  // VIEWER TRACKS
  const attachViewerTrack = useCallback((track) => {
    if (track.kind === 'video') {
      viewerVideoTrackRef.current = track
    }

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
        element.play().catch(() => setSoundBlocked(true))
      }

      if (track.kind === 'video') {
        element.play().catch(() => setSoundBlocked(true))
      }
    } catch (err) {
      console.error('Track attach error:', err)
    }
  }, [])

  useEffect(() => {
    if (!watchingStream || !viewerRoomRef.current) return

    const room = viewerRoomRef.current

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
  }, [watchingStream, attachViewerTrack])

  // WATCH STREAM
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
    setViewerPaused(false)
    setChatMessages([])
    setChatOpen(true)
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

        if (track.kind === 'video') {
          viewerVideoTrackRef.current = null
        }
      })

      room.on(RoomEvent.DataReceived, receiveChatMessage)
      room.on(RoomEvent.ParticipantConnected, updateViewerViewerCount)
      room.on(RoomEvent.ParticipantDisconnected, updateViewerViewerCount)

      room.on(RoomEvent.Disconnected, () => {
        viewerRoomRef.current = null
        setWatchingStream(null)
        setViewerReady(false)
        setViewerCount(0)
        pendingTracksRef.current.clear()
      })

      viewerRoomRef.current = room
      setWatchingStream(stream)

      await room.connect(tokenData.serverUrl, tokenData.token)
      updateViewerViewerCount()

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

  // LIVE EDGE: PAUSE / RESUME
  const toggleViewerPause = async () => {
    const video = viewerVideoRef.current
    const track = viewerVideoTrackRef.current

    if (!video || !track) return

    if (!viewerPaused) {
      video.pause()
      setViewerPaused(true)
      return
    }

    try {
      track.detach(video)
      track.attach(video)
      video.muted = true
      await video.play()
      setViewerPaused(false)
      setSoundBlocked(true)
    } catch (err) {
      console.error('Resume playback error:', err)
      setError('Не удалось возобновить воспроизведение')
    }
  }

  // ENABLE SOUND
  const enableSound = async () => {
    try {
      if (viewerAudioRef.current) {
        viewerAudioRef.current.muted = false
        await viewerAudioRef.current.play()
      }

      setSoundBlocked(false)
    } catch (err) {
      console.error('Audio playback error:', err)
      setSoundBlocked(true)
    }
  }

  // STOP WATCHING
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

    viewerVideoTrackRef.current = null
    pendingTracksRef.current.clear()

    setWatchingStream(null)
    setViewerReady(false)
    setSoundBlocked(false)
    setViewerPaused(false)
    setViewerCount(0)
    setChatMessages([])
    setError('')
  }

  // CLEANUP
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

  // CHAT UI
  const renderChat = () => (
    <div className="streams-chat">
      <div className="streams-chat-heading">
        <div>
          <span className="streams-card-label">ОБЩЕНИЕ</span>
          <h3>Чат трансляции</h3>
        </div>

        <span className="streams-chat-count">
          {chatMessages.length}
        </span>
      </div>

      <div className="streams-chat-messages">
        {chatMessages.length === 0 ? (
          <div className="streams-chat-empty">
            <div className="streams-chat-empty-icon">✦</div>
            <strong>Пока тихо</strong>
            <span>Будь первым, кто начнёт общение.</span>
          </div>
        ) : (
          chatMessages.map((message) => (
            <div
              key={message.id}
              className={`streams-chat-message ${message.own ? 'own' : ''}`}
            >
              <div className="streams-chat-message-top">
                <strong>{message.own ? 'Вы' : message.sender}</strong>
                <time>
                  {new Date(message.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </time>
              </div>

              <p>{message.text}</p>
            </div>
          ))
        )}

        <div ref={chatEndRef} />
      </div>

      <form className="streams-chat-form" onSubmit={sendChatMessage}>
        <input
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          maxLength={500}
          placeholder="Написать сообщение..."
          disabled={!user || sendingMessage}
        />

        <button
          type="submit"
          disabled={!chatInput.trim() || sendingMessage || !user}
          aria-label="Отправить сообщение"
        >
          {sendingMessage ? '...' : '➤'}
        </button>
      </form>

      {!user && (
        <p className="streams-chat-hint">
          Войдите в аккаунт, чтобы писать в чат.
        </p>
      )}
    </div>
  )

  // RENDER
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

            <div className="streams-viewer-counter">
              <span className="viewer-counter-dot" />
              <strong>{viewerCount}</strong>
              <span>зрителей</span>
            </div>
          </div>

          <div className={`streams-host-layout ${chatOpen ? '' : 'chat-closed'}`}>
            <div className="streams-host-main">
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
            </div>

            {chatOpen && (
              <aside className="streams-chat-column">
                {renderChat()}
              </aside>
            )}
          </div>

          <div className="streams-host-footer">
            <p className="streams-hint">
              Не закрывай страницу, пока идёт трансляция.
            </p>

            <button
              className="streams-chat-toggle"
              onClick={() => setChatOpen(!chatOpen)}
            >
              {chatOpen ? 'Скрыть чат' : 'Показать чат'}
              <span>{chatOpen ? '→' : '←'}</span>
            </button>
          </div>
        </section>
      )}

      {watchingStream && (
        <section className={`streams-viewer-card ${chatOpen ? '' : 'chat-closed'}`}>
          <div className="streams-viewer-main">
            <div className="streams-viewer-player">
              <video
                ref={viewerVideoRef}
                autoPlay
                playsInline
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

            <div className="streams-viewer-toolbar">
              <div className="streams-viewer-live-status">
                <span className="viewer-counter-dot" />
                <strong>{viewerCount}</strong>
                <span>зрителей</span>
              </div>

              <div className="streams-viewer-buttons">
                <button onClick={toggleViewerPause}>
                  {viewerPaused ? 'Продолжить LIVE' : 'Пауза'}
                </button>

                {soundBlocked && (
                  <button onClick={enableSound}>
                    Включить звук
                  </button>
                )}

                <button
                  className="streams-chat-toggle"
                  onClick={() => setChatOpen(!chatOpen)}
                >
                  {chatOpen ? 'Скрыть чат' : 'Показать чат'}
                </button>

                <button className="streams-disconnect-button" onClick={stopWatching}>
                  Отключиться
                </button>
              </div>
            </div>

            <div className="streams-viewer-info">
              <div className="streams-card-label">СЕЙЧАС СМОТРИШЬ</div>
              <h2>{watchingStream.title}</h2>
              <p>Прямая трансляция автора Golda</p>
            </div>
          </div>

          {chatOpen && (
            <aside className="streams-chat-column">
              {renderChat()}
            </aside>
          )}
        </section>
      )}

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

      
    </main>
  )
}