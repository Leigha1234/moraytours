import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const SUPABASE_URL = 'https://nuhtilpanqgppxvxiwyf.supabase.co';

const SUPABASE_KEY = 'sb_publishable_xWZ2Z1VQucC_oStuFEDQ5Q_jRu8kavc';

export const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);
