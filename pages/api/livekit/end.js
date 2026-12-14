
import { createClient } from '@supabase/supabase-js'
import { RoomServiceClient } from 'livekit-server-sdk'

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

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

    if (!supabaseUrl || !anonKey || !serviceKey) {
      return res.status(500).json({
        error: 'Supabase is not configured',
      })
    }

    const authClient = createClient(
      supabaseUrl,
      anonKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    )

    const {
      data: { user },
      error: authError,
    } = await authClient.auth.getUser(accessToken)

    if (authError || !user) {
      return res.status(401).json({
        error: 'Invalid session',
      })
    }

    // 2. Проверяем ID трансляции
    const { streamId } = req.body || {}

    if (
      typeof streamId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(streamId)
    ) {
      return res.status(400).json({
        error: 'Invalid stream ID',
      })
    }

    // 3. Создаём административный клиент
    const adminClient = createClient(
      supabaseUrl,
      serviceKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    )

    // 4. Получаем трансляцию
    const { data: stream, error: streamError } =
      await adminClient
        .from('live_streams')
        .select('id, host_id, room_name, status')
        .eq('id', streamId)
        .maybeSingle()

    if (streamError || !stream) {
      return res.status(404).json({
        error: 'Stream not found',
      })
    }

    // 5. Проверяем владельца
    if (stream.host_id !== user.id) {
      return res.status(403).json({
        error: 'Only the host can end this stream',
      })
    }

    if (stream.status === 'ended') {
      return res.status(200).json({
        success: true,
        message: 'Stream already ended',
      })
    }

    // 6. Закрываем комнату LiveKit
    const apiKey = process.env.LIVEKIT_API_KEY
    const apiSecret = process.env.LIVEKIT_API_SECRET
    const livekitUrl = process.env.LIVEKIT_URL

    if (!apiKey || !apiSecret || !livekitUrl) {
      return res.status(500).json({
        error: 'LiveKit is not configured',
      })
    }

    const apiUrl = livekitUrl
      .replace(/^wss:/, 'https:')
      .replace(/^ws:/, 'http:')

    const roomService = new RoomServiceClient(
      apiUrl,
      apiKey,
      apiSecret
    )

    // Сначала меняем статус в базе
    const { error: updateError } = await adminClient
      .from('live_streams')
      .update({
        status: 'ended',
        ended_at: new Date().toISOString(),
      })
      .eq('id', stream.id)
      .in('status', ['starting', 'live'])

    if (updateError) {
      console.error('Stream update error:', updateError)

      return res.status(500).json({
        error: 'Could not end stream',
      })
    }

    // Затем закрываем комнату и отключаем участников
    try {
      await roomService.deleteRoom(stream.room_name)
    } catch (roomError) {
      console.error('LiveKit room deletion error:', roomError)
    }

    return res.status(200).json({
      success: true,
      message: 'Stream ended',
    })

  } catch (error) {
    console.error('LiveKit end error:', error)

    return res.status(500).json({
      error: 'Could not end stream',
    })
  }
}
