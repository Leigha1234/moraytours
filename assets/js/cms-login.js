import { supabase } from './supabase.js';

const form = document.getElementById('login-form');
const button = document.getElementById('login-button');
const message = document.getElementById('login-message');

async function checkAdmin() {
    const { data, error } = await supabase.rpc('is_cms_admin');
    if (error) throw error;
    return data === true;
}

async function checkSession() {
    try {
        const { data: { session }, error } =
            await supabase.auth.getSession();

        if (error) throw error;

        if (session) {
            if (await checkAdmin()) {
                window.location.replace('./dashboard.html');
            } else {
                await supabase.auth.signOut();
            }
        }
    } catch {
        message.textContent = 'Unable to verify your session.';
    }
}

form.addEventListener('submit', async (event) => {
    event.preventDefault();

    button.disabled = true;
    button.textContent = 'Signing in...';
    message.textContent = '';

    try {
        const { error } = await supabase.auth.signInWithPassword({
            email: document.getElementById('email').value.trim(),
            password: document.getElementById('password').value
        });

        if (error) throw error;

        if (!(await checkAdmin())) {
            await supabase.auth.signOut();
            throw new Error('You do not have CMS administrator access.');
        }

        window.location.replace('./dashboard.html');

    } catch (error) {
        message.textContent = error.message || 'Unable to sign in.';
    } finally {
        button.disabled = false;
        button.textContent = 'Sign in';
    }
});

checkSession();
