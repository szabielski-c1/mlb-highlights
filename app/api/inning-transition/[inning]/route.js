import { NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';

/**
 * Serve inning transition video files
 * GET /api/inning-transition/top-1
 * GET /api/inning-transition/bot-4
 */

// Handle CORS preflight requests
export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Max-Age': '86400',
    },
  });
}

export async function GET(request, { params }) {
  try {
    const { inning } = await params;

    // Validate inning format (top-1 through top-9, bot-1 through bot-9)
    const validPattern = /^(top|bot)-[1-9]$/;
    if (!validPattern.test(inning)) {
      return NextResponse.json(
        { error: 'Invalid inning format. Use top-1 through top-9 or bot-1 through bot-9' },
        { status: 400 }
      );
    }

    const videoPath = path.join(process.cwd(), 'innings', `${inning}.mp4`);

    // Check if file exists and get stats
    let stats;
    try {
      stats = await fs.stat(videoPath);
    } catch {
      return NextResponse.json(
        { error: `Transition video not found: ${inning}` },
        { status: 404 }
      );
    }

    const fileSize = stats.size;
    const range = request.headers.get('range');

    // Handle range requests for video seeking
    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      const chunkSize = end - start + 1;

      // Read only the requested range
      const fileHandle = await fs.open(videoPath, 'r');
      const buffer = Buffer.alloc(chunkSize);
      await fileHandle.read(buffer, 0, chunkSize, start);
      await fileHandle.close();

      return new NextResponse(buffer, {
        status: 206,
        headers: {
          'Content-Type': 'video/mp4',
          'Content-Length': chunkSize.toString(),
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          'Access-Control-Expose-Headers': 'Content-Length, Content-Range',
        },
      });
    }

    // No range request - return full file
    const videoBuffer = await fs.readFile(videoPath);

    return new NextResponse(videoBuffer, {
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Length': videoBuffer.length.toString(),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Expose-Headers': 'Content-Length, Content-Range',
      },
    });
  } catch (error) {
    console.error('Error serving inning transition:', error);
    return NextResponse.json(
      { error: 'Failed to serve transition video' },
      { status: 500 }
    );
  }
}
