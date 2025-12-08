import { NextResponse } from 'next/server';

/**
 * Proxy MLB video URLs to add required headers
 * Supports range requests for efficient video streaming (required by Remotion)
 * GET /api/video-proxy?url=<encoded-video-url>
 */
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const videoUrl = searchParams.get('url');

  if (!videoUrl) {
    return NextResponse.json(
      { error: 'Missing url parameter' },
      { status: 400 }
    );
  }

  // Only allow MLB video URLs
  const allowedDomains = [
    'fastball-clips.mlb.com',
    'mlb-cuts-diamond.mlb.com',
    'mediadownloads.mlb.com',
  ];

  let url;
  try {
    url = new URL(videoUrl);
  } catch {
    return NextResponse.json(
      { error: 'Invalid URL' },
      { status: 400 }
    );
  }

  if (!allowedDomains.some(domain => url.hostname.includes(domain))) {
    return NextResponse.json(
      { error: 'URL domain not allowed' },
      { status: 403 }
    );
  }

  try {
    // Check for range header from client
    const rangeHeader = request.headers.get('range');

    // Build headers for upstream request
    const fetchHeaders = {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:92.0) Gecko/20100101 Firefox/92.0',
      'Accept': '*/*',
      'Accept-Language': 'en-US,en;q=0.5',
      'Origin': 'https://www.mlb.com',
      'Referer': 'https://www.mlb.com/',
    };

    // Forward range header if present
    if (rangeHeader) {
      fetchHeaders['Range'] = rangeHeader;
    }

    // Fetch from upstream with range support
    const response = await fetch(videoUrl, { headers: fetchHeaders });

    if (!response.ok && response.status !== 206) {
      return NextResponse.json(
        { error: `Failed to fetch video: ${response.status}` },
        { status: response.status }
      );
    }

    // Get content info from upstream response
    const contentType = response.headers.get('Content-Type') || 'video/mp4';
    const contentLength = response.headers.get('Content-Length');
    const contentRange = response.headers.get('Content-Range');
    const acceptRanges = response.headers.get('Accept-Ranges') || 'bytes';

    // Build response headers
    const responseHeaders = {
      'Content-Type': contentType,
      'Accept-Ranges': acceptRanges,
      'Cache-Control': 'public, max-age=86400',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Allow-Headers': 'Range',
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
    };

    if (contentLength) {
      responseHeaders['Content-Length'] = contentLength;
    }

    if (contentRange) {
      responseHeaders['Content-Range'] = contentRange;
    }

    // Stream the response body (more efficient than loading entire file)
    return new NextResponse(response.body, {
      status: response.status, // 200 or 206
      headers: responseHeaders,
    });
  } catch (error) {
    console.error('Video proxy error:', error);
    return NextResponse.json(
      { error: 'Failed to proxy video' },
      { status: 500 }
    );
  }
}

// Handle preflight requests for CORS
export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Allow-Headers': 'Range',
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
      'Access-Control-Max-Age': '86400',
    },
  });
}

// Also support HEAD requests for video metadata
export async function HEAD(request) {
  const { searchParams } = new URL(request.url);
  const videoUrl = searchParams.get('url');

  if (!videoUrl) {
    return NextResponse.json({ error: 'Missing url parameter' }, { status: 400 });
  }

  try {
    const response = await fetch(videoUrl, {
      method: 'HEAD',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:92.0) Gecko/20100101 Firefox/92.0',
        'Origin': 'https://www.mlb.com',
        'Referer': 'https://www.mlb.com/',
      },
    });

    return new NextResponse(null, {
      status: response.status,
      headers: {
        'Content-Type': response.headers.get('Content-Type') || 'video/mp4',
        'Content-Length': response.headers.get('Content-Length') || '0',
        'Accept-Ranges': response.headers.get('Accept-Ranges') || 'bytes',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
      },
    });
  } catch (error) {
    console.error('Video proxy HEAD error:', error);
    return NextResponse.json({ error: 'Failed to get video info' }, { status: 500 });
  }
}
