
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

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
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
    } = await supabase.auth.getUser(accessToken)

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

    // 3. Создаём административный клиент Supabase
    const adminClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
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
        .single()

    if (streamError || !stream) {
      return res.status(404).json({
        error: 'Stream not found',
      })
    }

    if (stream.host_id !== user.id) {
      return res.status(403).json({
        error: 'Only the host can activate this stream',
      })
    }

    if (stream.status !== 'starting') {
      return res.status(409).json({
        error: 'Stream is not starting',
      })
    }

    // 5. Проверяем подключение ведущего к LiveKit
    const livekitUrl = process.env.LIVEKIT_URL
    const apiKey = process.env.LIVEKIT_API_KEY
    const apiSecret = process.env.LIVEKIT_API_SECRET

    if (!livekitUrl || !apiKey || !apiSecret) {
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

    const participants = await roomService.listParticipants(
      stream.room_name
    )

    const hostConnected = participants.some(
      participant => participant.identity === user.id
    )

    if (!hostConnected) {
      return res.status(409).json({
        error: 'Host is not connected to LiveKit',
      })
    }

    // 6. Переводим трансляцию в статус live
    const { data: updatedStream, error: updateError } =
      await adminClient
        .from('live_streams')
        .update({
          status: 'live',
          started_at: new Date().toISOString(),
        })
        .eq('id', stream.id)
        .eq('status', 'starting')
        .select('id, title, status, started_at')
        .single()

    if (updateError || !updatedStream) {
      console.error('Stream activation error:', updateError)

      return res.status(500).json({
        error: 'Could not activate stream',
      })
    }

    return res.status(200).json({
      success: true,
      stream: updatedStream,
    })

  } catch (error) {
    console.error('LiveKit activation error:', error)

    return res.status(500).json({
      error: 'Could not activate stream',
    })
  }
}
