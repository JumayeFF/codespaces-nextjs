
import { createClient } from '@supabase/supabase-js'
import { AccessToken } from 'livekit-server-sdk'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({
      error: 'Method not allowed',
    })
  }

  try {
    // 1. Проверяем авторизацию
    const authHeader = req.headers.authorization

    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({
        error: 'Authorization required',
      })
    }

    const accessToken = authHeader.slice(7)

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {
        global: {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        },
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    )

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(accessToken)

    if (authError || !user) {
      return res.status(401).json({
        error: 'Invalid session',
      })
    }

    // 2. Получаем ID трансляции
    const { streamId } = req.body || {}

    if (
      typeof streamId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(streamId)
    ) {
      return res.status(400).json({
        error: 'Invalid stream ID',
      })
    }

    // 3. Получаем трансляцию с учётом RLS
    const { data: stream, error: streamError } = await supabase
      .from('live_streams')
      .select('id, host_id, room_name, status, access_type')
      .eq('id', streamId)
      .maybeSingle()

    if (streamError || !stream) {
      return res.status(404).json({
        error: 'Stream not found or access denied',
      })
    }

    // 4. Определяем права пользователя
    const isHost = stream.host_id === user.id

    if (isHost) {
      if (stream.status !== 'starting') {
        return res.status(403).json({
          error: 'Stream is not waiting to start',
        })
      }
    } else {
      if (
        stream.status !== 'live' ||
        stream.access_type !== 'public'
      ) {
        return res.status(403).json({
          error: 'Stream is not available',
        })
      }
    }

    // 5. Проверяем настройки LiveKit
    const apiKey = process.env.LIVEKIT_API_KEY
    const apiSecret = process.env.LIVEKIT_API_SECRET
    const livekitUrl = process.env.LIVEKIT_URL

    if (!apiKey || !apiSecret || !livekitUrl) {
      console.error('LiveKit environment variables are missing')

      return res.status(500).json({
        error: 'LiveKit is not configured',
      })
    }

    // 6. Создаём токен с соответствующими правами
    const token = new AccessToken(apiKey, apiSecret, {
      identity: user.id,
      ttl: '1h',
    })

    token.addGrant({
      roomJoin: true,
      room: stream.room_name,
      canPublish: isHost,
      canSubscribe: true,
      canPublishData: isHost,
    })

    const jwt = await token.toJwt()

    return res.status(200).json({
      token: jwt,
      serverUrl: livekitUrl,
      roomName: stream.room_name,
      role: isHost ? 'host' : 'viewer',
    })

  } catch (error) {
    console.error('LiveKit token error:', error)

    return res.status(500).json({
      error: 'Could not create LiveKit token',
    })
  }
}
