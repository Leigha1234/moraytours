import { supabase } from './supabase.js';

export async function requireAdmin() {
    try {
        const { data: { user }, error } =
            await supabase.auth.getUser();

        if (error || !user) {
            window.location.replace('./index.html');
            return null;
        }

        const { data: allowed, error: adminError } =
            await supabase.rpc('is_cms_admin');

        if (adminError || allowed !== true) {
            await supabase.auth.signOut();
            window.location.replace('./index.html');
            return null;
        }

        return user;

    } catch {
        window.location.replace('./index.html');
        return null;
    }
}

export async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) {
        alert('Unable to sign out. Please try again.');
        return;
    }
    window.location.replace('./index.html');
}
