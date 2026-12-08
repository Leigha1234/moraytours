import { supabase } from './supabase.js';
import { requireAdmin, signOut } from './cms-auth.js';

async function initialise() {
    const user = await requireAdmin();
    if (!user) return;

    document.getElementById('loading-screen').hidden = true;
    document.getElementById('cms-layout').hidden = false;

    document.getElementById('logout-button')
        .addEventListener('click', signOut);

    try {
        const { data: admin, error } = await supabase
            .from('cms_admins')
            .select('full_name')
            .eq('user_id', user.id)
            .single();

        if (error) throw error;

        document.getElementById('admin-name').textContent =
            admin.full_name?.split(' ')[0] || 'there';

        const today = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Europe/London',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).formatToParts(new Date());

        const part = type => today.find(p => p.type === type).value;
        const date = `${part('year')}-${part('month')}-${part('day')}`;

        const [blogs, packages, gallery] = await Promise.all([
            supabase.from('blogs')
                .select('*', { count: 'exact', head: true })
                .eq('status', 'published')
                .lte('published_at', new Date().toISOString()),

            supabase.from('package_deals')
                .select('*', { count: 'exact', head: true })
                .eq('status', 'published')
                .or(`available_from.is.null,available_from.lte.${date}`)
                .or(`available_until.is.null,available_until.gte.${date}`),

            supabase.from('gallery_photos')
                .select('*', { count: 'exact', head: true })
                .eq('is_visible', true)
        ]);

        if (blogs.error || packages.error || gallery.error) {
            throw new Error('Some dashboard statistics could not be loaded.');
        }

        document.getElementById('blog-count').textContent =
            blogs.count ?? 0;

        document.getElementById('package-count').textContent =
            packages.count ?? 0;

        document.getElementById('gallery-count').textContent =
            gallery.count ?? 0;

    } catch (error) {
        document.getElementById('dashboard-message').textContent =
            error.message;
    }
}

initialise();
