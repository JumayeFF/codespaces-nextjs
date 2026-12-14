
import { createClient } from '@supabase/supabase-js'
import { RoomServiceClient } from 'livekit-server-sdk'

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate')

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const { streamId } = req.query

    if (
      typeof streamId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(streamId)
    ) {
      return res.status(400).json({ error: 'Invalid stream ID' })
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
    const livekitUrl = process.env.LIVEKIT_URL
    const livekitApiKey = process.env.LIVEKIT_API_KEY
    const livekitApiSecret = process.env.LIVEKIT_API_SECRET

    if (
      !supabaseUrl ||
      !serviceKey ||
      !livekitUrl ||
      !livekitApiKey ||
      !livekitApiSecret
    ) {
      return res.status(500).json({
        error: 'Server configuration is incomplete',
      })
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })

    const { data: stream, error: streamError } = await supabaseAdmin
      .from('live_streams')
      .select('id, host_id, room_name, status, access_type')
      .eq('id', streamId)
      .maybeSingle()

    if (streamError) {
      throw streamError
    }

    if (
      !stream ||
      stream.status !== 'live' ||
      stream.access_type !== 'public'
    ) {
      return res.status(404).json({
        error: 'Live stream not found',
      })
    }

    const roomService = new RoomServiceClient(
      livekitUrl,
      livekitApiKey,
      livekitApiSecret
    )

    const participants = await roomService.listParticipants(
      stream.room_name
    )

    const viewers = participants.filter(
      participant => participant.identity !== stream.host_id
    ).length

    return res.status(200).json({
      viewers,
    })
  } catch (error) {
    console.error('Viewer count error:', error)

    return res.status(500).json({
      error: 'Could not load viewer count',
    })
  }
}
