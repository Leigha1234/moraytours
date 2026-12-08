import { supabase } from './supabase.js';
import DOMPurify from 'https://cdn.jsdelivr.net/npm/dompurify@3.2.7/+esm';

const escape = value => String(value ?? '').replace(
    /[&<>"']/g,
    c => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[c]
);

function safeImage(value) {
    if (!value) return '';

    try {
        const url = new URL(value, document.baseURI);

        if (!['http:', 'https:'].includes(url.protocol)) {
            return '';
        }

        return escape(url.href);
    } catch {
        return '';
    }
}

function formatDate(value) {
    if (!value) return '';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '';

    return date.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    });
}

function todayUK() {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/London',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(new Date());

    const get = type => parts.find(p => p.type === type).value;

    return `${get('year')}-${get('month')}-${get('day')}`;
}

function empty(message) {
    return `<div class="cms-empty"><p>${escape(message)}</p></div>`;
}

function cleanHTML(html) {
    return DOMPurify.sanitize(html || '', {
        ALLOWED_TAGS: [
            'p','br','div','h2','h3','strong','b','em','i',
            'ul','ol','li','blockquote','a','img'
        ],
        ALLOWED_ATTR: ['href','src','alt','title']
    });
}

async function loadBlogs() {
    const container = document.getElementById('public-blogs');

    if (!container) return;

    const { data, error } = await supabase
        .from('blogs')
        .select('title,slug,excerpt,cover_image,cover_image_alt,author,published_at')
        .eq('status', 'published')
        .lte('published_at', new Date().toISOString())
        .order('published_at', { ascending: false });

    if (error) {
        container.innerHTML = empty(
            'Our stories are temporarily unavailable. Please check back soon.'
        );
        return;
    }

    if (!data.length) {
        container.innerHTML = empty(
            'New stories and adventures are coming soon.'
        );
        return;
    }

    container.innerHTML = data.map(blog => `
        <article class="card">
            ${safeImage(blog.cover_image)
                ? `<img class="blog-card-image"
                    src="${safeImage(blog.cover_image)}"
                    alt="${escape(blog.cover_image_alt || blog.title)}"
                    loading="lazy">`
                : `<div class="blog-card-placeholder">Moray Tours</div>`
            }

            <div class="content">
                <div class="blog-meta">
                    ${escape(formatDate(blog.published_at))}
                </div>

                <h3>${escape(blog.title)}</h3>
                <p>${escape(blog.excerpt)}</p>

                <a class="link"
                    href="article.html?slug=${encodeURIComponent(blog.slug)}">
                    Read story →
                </a>
            </div>
        </article>
    `).join('');
}

async function loadArticle() {
    const container = document.getElementById('public-article');

    if (!container) return;

    const params = new URLSearchParams(location.search);
    const slug = params.get('slug');

    if (!slug) {
        container.innerHTML = empty('Story not found.');
        return;
    }

    let preview = false;

    if (params.get('preview') === '1') {
        const { data, error } = await supabase.rpc('is_cms_admin');

        preview = !error && data === true;
    }

    let query = supabase
        .from('blogs')
        .select('*')
        .eq('slug', slug);

    if (!preview) {
        query = query
            .eq('status', 'published')
            .lte('published_at', new Date().toISOString());
    }

    const { data: blog, error } = await query.maybeSingle();

    if (error || !blog) {
        container.innerHTML = empty(
            'This story could not be found or is not yet published.'
        );
        return;
    }

    document.title = `${blog.seo_title || blog.title} | Moray Tours`;

    document.querySelector('meta[name="description"]')
        ?.setAttribute(
            'content',
            blog.seo_description || blog.excerpt || blog.title
        );

    if (preview) {
        const banner = document.createElement('div');
        banner.className = 'cms-preview-banner';
        banner.textContent = 'CMS preview — administrator view';
        document.body.prepend(banner);

        const robots = document.createElement('meta');
        robots.name = 'robots';
        robots.content = 'noindex,nofollow';
        document.head.appendChild(robots);
    }

    container.innerHTML = `
        <article class="blog-article">
            <div class="article-intro">
                <span class="eyebrow">THE MORAY TOURS JOURNAL</span>

                <h1>${escape(blog.title)}</h1>

                <p class="article-excerpt">
                    ${escape(blog.excerpt)}
                </p>

                <div class="blog-meta">
                    By ${escape(blog.author || 'Andrew')}
                    ${blog.published_at
                        ? ` · ${escape(formatDate(blog.published_at))}`
                        : ''}
                </div>
            </div>

            ${safeImage(blog.cover_image)
                ? `<img class="article-cover"
                    src="${safeImage(blog.cover_image)}"
                    alt="${escape(blog.cover_image_alt || blog.title)}">`
                : ''}

            <div class="article-content">
                ${cleanHTML(blog.content)}
            </div>
        </article>

        <div class="center">
            <a class="btn dark" href="contact.html">
                Plan your Scottish adventure
            </a>
        </div>
    `;
}

async function loadPackages() {
    const container = document.getElementById('public-packages');

    if (!container) return;

    const today = todayUK();

    const { data, error } = await supabase
        .from('package_deals')
        .select('*')
        .eq('status', 'published')
        .or(`available_from.is.null,available_from.lte.${today}`)
        .or(`available_until.is.null,available_until.gte.${today}`)
        .order('featured', { ascending: false })
        .order('sort_order');

    if (error) {
        console.error('Package loading failed:', error.message);
        return;
    }

    if (!data.length) return;

    container.innerHTML = data.map(item => `
        <article class="card">
            ${safeImage(item.cover_image)
                ? `<img class="package-image"
                    src="${safeImage(item.cover_image)}"
                    alt="${escape(item.cover_image_alt || item.title)}"
                    loading="lazy">`
                : ''}

            <div class="content">

                ${item.featured
                    ? '<span class="package-featured">Featured experience</span>'
                    : ''}

                <h3>${escape(item.title)}</h3>

                ${item.duration
                    ? `<span class="eyebrow">${escape(item.duration)}</span>`
                    : ''}

                <p>${escape(item.short_description)}</p>

                ${item.price !== null
                    ? `<div class="price">
                        ${escape(item.price_label)}
                        £${Number(item.price).toLocaleString('en-GB', {
                            maximumFractionDigits: 2
                        })}
                       </div>`
                    : ''}

                ${item.description
                    ? `<p style="white-space:pre-line">${escape(item.description)}</p>`
                    : ''}

                ${(item.inclusions || []).length
                    ? `<h4>What's included</h4>
                       <ul class="package-inclusions">
                           ${item.inclusions.map(inclusion =>
                               `<li>${escape(inclusion)}</li>`
                           ).join('')}
                       </ul>`
                    : ''}

                ${item.available_until
                    ? `<p class="notice">
                        Available until ${escape(formatDate(item.available_until))}
                       </p>`
                    : ''}

                <a class="btn dark"
                    href="contact.html?package=${encodeURIComponent(item.title)}">
                    Enquire now
                </a>
            </div>
        </article>
    `).join('');

    document.getElementById('cms-package-section').hidden = false;
}

async function loadGallery() {
    const container = document.getElementById('public-gallery');

    if (!container) return;

    const { data, error } = await supabase
        .from('gallery_photos')
        .select('*')
        .eq('is_visible', true)
        .order('sort_order')
        .order('created_at');

    if (error) {
        console.error('Gallery loading failed:', error.message);
        return;
    }

    if (!data.length) return;

    const photos = data.filter(photo => safeImage(photo.image_url));

    if (!photos.length) return;

    let expanded = false;

    function render() {
        const visible = expanded ? photos : photos.slice(0, 6);

        container.innerHTML = visible.map(photo => `
            <figure class="cms-gallery-item">
                <a href="${safeImage(photo.image_url)}"
                    target="_blank" rel="noopener">
                    <img
                        src="${safeImage(photo.image_url)}"
                        alt="${escape(photo.alt_text || photo.title)}"
                        loading="lazy">
                </a>

                ${photo.caption
                    ? `<figcaption>${escape(photo.caption)}</figcaption>`
                    : ''}
            </figure>
        `).join('');

        const button = document.getElementById('cms-gallery-more');

        button.hidden = photos.length <= 6;
        button.textContent = expanded ? 'View fewer' : 'View more photographs';
    }

    document.getElementById('cms-gallery-more')
        .addEventListener('click', () => {
            expanded = !expanded;
            render();
        });

    render();

    document.getElementById('cms-gallery-section').hidden = false;
}

Promise.allSettled([
    loadBlogs(),
    loadArticle(),
    loadPackages(),
    loadGallery()
]).then(results => {
    results.forEach(result => {
        if (result.status === 'rejected') {
            console.error(result.reason);
        }
    });
});
