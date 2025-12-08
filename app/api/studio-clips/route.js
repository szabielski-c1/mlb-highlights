import { NextResponse } from 'next/server';
import { writeFile, readFile, mkdir } from 'fs/promises';
import path from 'path';

const CLIPS_FILE = path.join(process.cwd(), 'public', 'studio-clips.json');

// Ensure public directory exists
async function ensurePublicDir() {
  const publicDir = path.join(process.cwd(), 'public');
  try {
    await mkdir(publicDir, { recursive: true });
  } catch (e) {
    // Directory already exists
  }
}

// CORS headers for Studio access (runs on different port)
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

// Handle CORS preflight
export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders });
}

// GET - Read current clips for Studio
export async function GET() {
  try {
    const data = await readFile(CLIPS_FILE, 'utf-8');
    return NextResponse.json(JSON.parse(data), { headers: corsHeaders });
  } catch (error) {
    // Return empty clips if file doesn't exist
    return NextResponse.json({ clips: [], gameInfo: null }, { headers: corsHeaders });
  }
}

// POST - Save clips for Studio to use
export async function POST(request) {
  try {
    await ensurePublicDir();
    const body = await request.json();

    // Validate clips
    if (!body.clips || !Array.isArray(body.clips)) {
      return NextResponse.json({ error: 'Invalid clips data' }, { status: 400 });
    }

    // Save clips to file
    await writeFile(CLIPS_FILE, JSON.stringify(body, null, 2));

    return NextResponse.json({
      success: true,
      message: 'Clips saved for Remotion Studio',
      clipCount: body.clips.length
    });
  } catch (error) {
    console.error('Error saving studio clips:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
