import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// ============================================================================
// CONFIGURACIÓN DE SUPABASE
// Reemplaza estos valores con la URL y la Anon Key de tu proyecto en Supabase:
// Project Settings -> API -> Project URL & anon public key
// ============================================================================
export const SUPABASE_URL = 'https://vodrbnzmjzvctqnxobpt.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvZHJibnptanp2Y3RxbnhvYnB0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0NDM5ODIsImV4cCI6MjExMzAxOTk4Mn0.k9Pasa945mXFcCHLHIJAI0SRI10EYL3lzN201isA-88';

export function isSupabaseConfigured() {
  return (
    typeof SUPABASE_URL === 'string' &&
    SUPABASE_URL.startsWith('https://') &&
    !SUPABASE_URL.includes('TU-PROYECTO') &&
    typeof SUPABASE_ANON_KEY === 'string' &&
    SUPABASE_ANON_KEY.trim().length > 20 &&
    !SUPABASE_ANON_KEY.includes('TU_SUPABASE_ANON_KEY')
  );
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
