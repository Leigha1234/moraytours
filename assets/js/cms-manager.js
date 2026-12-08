import { supabase } from './supabase.js';
import { requireAdmin, signOut } from './cms-auth.js';
import DOMPurify from 'https://cdn.jsdelivr.net/npm/dompurify@3.2.7/+esm';

const page = document.body.dataset.page;
const editor = document.getElementById('editor');
const records = document.getElementById('records');
const notice = document.getElementById('notice');

const tables = {
    blogs: 'blogs',
    packages: 'package_deals',
    gallery: 'gallery_photos'
};

let user;
let items = [];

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

function cleanHTML(html) {
    return DOMPurify.sanitize(html || '', {
        ALLOWED_TAGS: [
            'p','br','div','h2','h3','strong','b','em','i',
            'ul','ol','li','blockquote','a','img'
        ],
        ALLOWED_ATTR: ['href','src','alt','title']
    });
}

function safeImage(value) {
    if (!value) return '';

    try {
        const url = new URL(value, location.origin + '/');

        if (!['http:', 'https:'].includes(url.protocol)) return '';

        return escape(url.href);
    } catch {
        return '';
    }
}

function notify(message, error = false) {
    notice.textContent = message;
    notice.className = error ? 'error' : '';
    notice.hidden = false;
    notice.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function slugify(value) {
    return value.toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
}

function field(label, name, value = '', type = 'text', required = false) {
    return `
        <label>${label}
            <input name="${name}" type="${type}"
                value="${escape(value)}"
                ${required ? 'required' : ''}
                ${type === 'number' ? 'step="any"' : ''}>
        </label>`;
}

function textarea(label, name, value = '') {
    return `
        <label>${label}
            <textarea name="${name}">${escape(value)}</textarea>
        </label>`;
}

function checkbox(label, name, checked) {
    return `
        <label class="checkbox-label">
            <input type="checkbox" name="${name}"
                ${checked ? 'checked' : ''}>
            ${label}
        </label>`;
}

function imageField(current = '') {
    return `
        <div class="upload-area">
            <label>Cover photograph
                <input type="file" name="image"
                    accept="image/jpeg,image/png,image/webp,image/avif">
            </label>
            <p class="help-text">
                Large photographs are automatically resized.
            </p>
            ${current ? `
                <img class="image-preview"
                     src="${safeImage(current)}" alt="Current cover">
            ` : ''}
        </div>`;
}

async function compressImage(file) {
    const allowed = [
        'image/jpeg', 'image/png', 'image/webp', 'image/avif'
    ];

    if (!allowed.includes(file.type)) {
        throw new Error('Please select a JPG, PNG, WebP or AVIF image.');
    }

    if (file.size > 30 * 1024 * 1024) {
        throw new Error('Please select an image smaller than 30 MB.');
    }

    const objectURL = URL.createObjectURL(file);

    try {
        const img = new Image();
        img.src = objectURL;
        await img.decode();

        const scale = Math.min(
            1,
            1800 / Math.max(img.width, img.height)
        );

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));

        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const blob = await new Promise(resolve =>
            canvas.toBlob(resolve, 'image/jpeg', 0.85)
        );

        if (!blob) throw new Error('Image compression failed.');

        return blob;
    } finally {
        URL.revokeObjectURL(objectURL);
    }
}

async function uploadImage(file, folder) {
    const blob = await compressImage(file);
    const path = `${folder}/${crypto.randomUUID()}.jpg`;

    const { error } = await supabase.storage
        .from('moray-media')
        .upload(path, blob, {
            contentType: 'image/jpeg',
            upsert: false
        });

    if (error) throw error;

    const { data } = supabase.storage
        .from('moray-media')
        .getPublicUrl(path);

    return {
        url: data.publicUrl,
        path
    };
}

async function saveRecord(data, id) {
    const query = supabase.from(tables[page]);

    const result = id
        ? await query.update(data).eq('id', id).select('id').single()
        : await query.insert(data).select('id').single();

    if (result.error) throw result.error;
}

function closeEditor() {
    editor.hidden = true;
    editor.innerHTML = '';
}

async function loadRecords() {
    let query = supabase.from(tables[page]).select('*');

    query = page === 'blogs'
        ? query.order('created_at', { ascending: false })
        : query.order('sort_order').order('created_at');

    const { data, error } = await query;

    if (error) {
        notify(error.message, true);
        return;
    }

    items = data || [];

    if (!items.length) {
        records.innerHTML = `
            <div class="empty-state">
                <h2>Nothing here yet.</h2>
                <p>Add your first ${
                    page === 'blogs' ? 'blog' :
                    page === 'packages' ? 'package deal' :
                    'gallery photograph'
                } to get started.</p>
                <button class="button primary" id="empty-add">
                    Get started
                </button>
            </div>`;

        document.getElementById('empty-add')
            .addEventListener('click', () => openEditor());

        return;
    }

    records.className = page === 'gallery'
        ? 'gallery-admin-grid'
        : 'record-list';

    records.innerHTML = items.map(item => {
        const published = page === 'gallery'
            ? item.is_visible
            : item.status === 'published';

        const photo = safeImage(
            item.cover_image || item.image_url
        );

        const title = item.title || 'Untitled photograph';

        return `
            <article class="${
                page === 'gallery'
                    ? 'gallery-admin-card'
                    : 'record-card'
            }">
                ${photo ? `<img src="${photo}" alt="">` : ''}
                <div class="record-info">
                    <span class="status-badge ${
                        published ? 'published' : ''
                    }">
                        ${published
                            ? page === 'gallery' ? 'Visible' : 'Published'
                            : page === 'gallery' ? 'Hidden' : 'Draft'}
                    </span>
                    <h3>${escape(title)}</h3>
                    <p>${escape(
                        item.excerpt ||
                        item.short_description ||
                        item.caption ||
                        ''
                    )}</p>
                    ${page === 'packages' && item.price !== null
                        ? `<p>£${escape(item.price)}</p>` : ''}
                    ${page === 'packages'
                        ? `<p>${escape(item.available_from || 'Any date')}
                            — ${escape(item.available_until || 'No expiry')}</p>`
                        : ''}
                </div>
                <div class="record-actions">
                    ${page === 'blogs'
                        ? `<a class="small-button"
                            href="../article.html?slug=${encodeURIComponent(item.slug)}&preview=1"
                            target="_blank" rel="noopener">
                            Preview
                           </a>`
                        : ''}
                    <button class="small-button"
                        data-action="edit"
                        data-id="${item.id}">Edit</button>

                    <button class="small-button"
                        data-action="toggle"
                        data-id="${item.id}">
                        ${published ? 'Hide' : 'Publish'}
                    </button>

                    <button class="small-button danger"
                        data-action="delete"
                        data-id="${item.id}">Delete</button>
                </div>
            </article>`;
    }).join('');
}

function blogEditor(item) {
    return `
        ${field('Blog title', 'title', item.title, 'text', true)}
        ${field('URL slug', 'slug', item.slug)}
        ${textarea('Short description', 'excerpt', item.excerpt)}
        ${imageField(item.cover_image)}
        ${field('Cover image description', 'cover_image_alt',
            item.cover_image_alt)}
        ${field('Author', 'author', item.author || 'Andrew')}

        <label>Blog content</label>

        <div class="rich-toolbar">
            <button type="button" class="small-button"
                data-format="bold"><b>Bold</b></button>
            <button type="button" class="small-button"
                data-format="italic"><i>Italic</i></button>
            <button type="button" class="small-button"
                data-format="h2">Heading</button>
            <button type="button" class="small-button"
                data-format="insertUnorderedList">Bullet list</button>
            <button type="button" class="small-button"
                data-format="insertOrderedList">Numbered list</button>
            <button type="button" class="small-button"
                id="insert-photo">Add photograph</button>
        </div>

        <input type="file" id="inline-photo"
            accept="image/jpeg,image/png,image/webp,image/avif"
            hidden>

        <div class="rich-editor" id="rich-content"
            contenteditable="true"
            role="textbox" aria-multiline="true"
            aria-label="Blog content">${
                cleanHTML(item.content)
            }</div>

        <details>
            <summary>Search engine settings (SEO)</summary>
            <div class="editor-form" style="margin-top:15px">
                ${field('SEO title', 'seo_title', item.seo_title)}
                ${textarea('SEO description', 'seo_description',
                    item.seo_description)}
            </div>
        </details>`;
}

function packageEditor(item) {
    return `
        ${field('Package name', 'title', item.title, 'text', true)}
        ${field('URL slug', 'slug', item.slug)}
        ${textarea('Short description', 'short_description',
            item.short_description)}
        ${textarea('Full description', 'description', item.description)}
        ${imageField(item.cover_image)}
        ${field('Cover image description', 'cover_image_alt',
            item.cover_image_alt)}

        <div class="form-grid">
            ${field('Price (£)', 'price', item.price, 'number')}
            ${field('Price label', 'price_label',
                item.price_label || 'From')}
        </div>

        ${field('Duration', 'duration', item.duration)}
        ${textarea("What's included (one item per line)",
            'inclusions', (item.inclusions || []).join('\n'))}

        <div class="form-grid">
            ${field('Available from', 'available_from',
                item.available_from, 'date')}
            ${field('Available until', 'available_until',
                item.available_until, 'date')}
        </div>

        <p class="help-text">
            Leave dates blank for an ongoing package.
            Expired packages are automatically hidden from visitors.
        </p>

        ${field('Display order', 'sort_order',
            item.sort_order ?? 0, 'number')}

        ${checkbox('Feature this package', 'featured', item.featured)}`;
}

function galleryEditor(item) {
    if (item.id) {
        return `
            <img class="image-preview"
                src="${safeImage(item.image_url)}" alt="">
            ${field('Photo title', 'title', item.title)}
            ${textarea('Caption', 'caption', item.caption)}
            ${field('Alternative text', 'alt_text', item.alt_text)}
            ${field('Category', 'category', item.category)}
            ${field('Display order', 'sort_order',
                item.sort_order ?? 0, 'number')}
            ${checkbox('Show on website', 'is_visible', item.is_visible)}
        `;
    }

    return `
        <div class="upload-area">
            <label>Select photographs
                <input type="file" name="photos" multiple required
                    accept="image/jpeg,image/png,image/webp,image/avif">
            </label>
            <p class="help-text">
                Select multiple photographs from your phone or computer.
                Images are automatically compressed.
            </p>
        </div>
        ${field('Category', 'category')}
        ${checkbox('Show photographs on website', 'is_visible', true)}
        <p class="help-text">
            You can add individual captions and alternative text
            after uploading.
        </p>`;
}

function openEditor(item = {}) {
    const heading = page === 'blogs' ? 'blog' :
        page === 'packages' ? 'package' : 'photograph';

    editor.hidden = false;

    editor.innerHTML = `
        <h2>${item.id ? 'Edit' : 'Add'} ${heading}</h2>

        <form id="content-form" class="editor-form">
            ${page === 'blogs' ? blogEditor(item) :
              page === 'packages' ? packageEditor(item) :
              galleryEditor(item)}

            <div class="form-actions">
                ${page === 'gallery'
                    ? `<button class="button primary" type="submit">
                        ${item.id ? 'Save changes' : 'Upload photographs'}
                       </button>`
                    : `
                        <button class="button primary"
                            type="submit" value="published">
                            Publish
                        </button>
                        <button class="button secondary"
                            type="submit" value="draft">
                            Save as draft
                        </button>
                    `}

                <button class="button secondary"
                    type="button" id="cancel-editor">Cancel</button>
            </div>
        </form>`;

    document.getElementById('cancel-editor')
        .addEventListener('click', closeEditor);

    const form = document.getElementById('content-form');

    if (page !== 'gallery') {
        const title = form.elements.title;
        const slug = form.elements.slug;

        title.addEventListener('input', () => {
            if (!item.id && !slug.dataset.manual) {
                slug.value = slugify(title.value);
            }
        });

        slug.addEventListener('input', () => {
            slug.dataset.manual = 'true';
        });
    }

    if (page === 'blogs') {
        const rich = document.getElementById('rich-content');

        editor.querySelectorAll('[data-format]').forEach(button => {
            button.addEventListener('mousedown', e => e.preventDefault());

            button.addEventListener('click', () => {
                rich.focus();

                if (button.dataset.format === 'h2') {
                    document.execCommand('formatBlock', false, 'h2');
                } else {
                    document.execCommand(button.dataset.format, false);
                }
            });
        });

        rich.addEventListener('paste', event => {
            event.preventDefault();

            const text = event.clipboardData.getData('text/plain');

            document.execCommand('insertText', false, text);
        });

        const photoInput = document.getElementById('inline-photo');

        document.getElementById('insert-photo')
            .addEventListener('click', () => photoInput.click());

        photoInput.addEventListener('change', async () => {
            if (!photoInput.files.length) return;

            const buttons = form.querySelectorAll('button');
            buttons.forEach(b => b.disabled = true);

            try {
                const image = await uploadImage(
                    photoInput.files[0], 'blogs'
                );

                const img = document.createElement('img');
                img.src = image.url;
                img.alt = '';

                rich.appendChild(img);
                rich.appendChild(document.createElement('p'));

                notify('Photograph added to your blog.');
            } catch (error) {
                notify(error.message, true);
            } finally {
                buttons.forEach(b => b.disabled = false);
                photoInput.value = '';
            }
        });
    }

    form.addEventListener('submit', event => {
        event.preventDefault();
        submitEditor(form, item, event.submitter?.value);
    });

    editor.scrollIntoView({ behavior: 'smooth' });
}

async function submitEditor(form, item, status) {
    const buttons = form.querySelectorAll('button');
    buttons.forEach(b => b.disabled = true);

    const fd = new FormData(form);
    const get = key => String(fd.get(key) || '').trim();
    const uploadedPaths = [];

    try {
        if (page === 'gallery') {
            if (item.id) {
                await saveRecord({
                    title: get('title'),
                    caption: get('caption'),
                    alt_text: get('alt_text'),
                    category: get('category'),
                    sort_order: Math.trunc(Number(get('sort_order')) || 0),
                    is_visible: fd.has('is_visible')
                }, item.id);
            } else {
                const files = Array.from(form.elements.photos.files);

                let order = items.reduce(
                    (max, photo) => Math.max(max, photo.sort_order || 0),
                    0
                ) + 1;

                let completed = 0;

                for (const file of files) {
                    notify(`Uploading ${completed + 1} of ${files.length}...`);

                    const uploaded = await uploadImage(file, 'gallery');

                    try {
                        await saveRecord({
                            image_url: uploaded.url,
                            storage_path: uploaded.path,
                            title: file.name.replace(/\.[^.]+$/, ''),
                            category: get('category'),
                            sort_order: order++,
                            is_visible: fd.has('is_visible')
                        });

                        completed++;
                    } catch (error) {
                        await supabase.storage
                            .from('moray-media')
                            .remove([uploaded.path]);

                        throw new Error(
                            `${completed} photograph(s) saved. ${error.message}`
                        );
                    }
                }
            }
        } else {
            const slug = slugify(get('slug') || get('title'));

            if (!slug) throw new Error('Please enter a valid title or URL slug.');

            const data = {
                title: get('title'),
                slug,
                cover_image: item.cover_image || null,
                cover_image_alt: get('cover_image_alt'),
                status: status === 'published' ? 'published' : 'draft'
            };

            if (page === 'blogs') {
                Object.assign(data, {
                    excerpt: get('excerpt'),
                    content: cleanHTML(
                        document.getElementById('rich-content').innerHTML
                    ),
                    author: get('author') || 'Andrew',
                    seo_title: get('seo_title'),
                    seo_description: get('seo_description'),
                    published_at: status === 'published'
                        ? item.published_at || new Date().toISOString()
                        : null
                });
            } else {
                const price = get('price') === ''
                    ? null : Number(get('price'));

                if (price !== null &&
                    (!Number.isFinite(price) || price < 0)) {
                    throw new Error('Please enter a valid price.');
                }

                if (get('available_from') &&
                    get('available_until') &&
                    get('available_until') < get('available_from')) {
                    throw new Error('The expiry date must follow the start date.');
                }

                Object.assign(data, {
                    short_description: get('short_description'),
                    description: get('description'),
                    price,
                    price_label: get('price_label'),
                    duration: get('duration'),
                    inclusions: get('inclusions')
                        .split('\n').map(s => s.trim()).filter(Boolean),
                    available_from: get('available_from') || null,
                    available_until: get('available_until') || null,
                    featured: fd.has('featured'),
                    sort_order: Math.trunc(Number(get('sort_order')) || 0)
                });
            }

            const file = form.elements.image.files[0];

            if (file) {
                const uploaded = await uploadImage(file, page);
                uploadedPaths.push(uploaded.path);
                data.cover_image = uploaded.url;
            }

            await saveRecord(data, item.id);
            uploadedPaths.length = 0;
        }

        closeEditor();
        notify('Your changes have been saved successfully.');
        await loadRecords();

    } catch (error) {
        if (uploadedPaths.length) {
            await supabase.storage
                .from('moray-media')
                .remove(uploadedPaths);
        }

        notify(error.message, true);

        if (page === 'gallery' && !item.id) {
            await loadRecords();
        }
    } finally {
        buttons.forEach(b => b.disabled = false);
    }
}

records.addEventListener('click', async event => {
    const button = event.target.closest('[data-action]');

    if (!button) return;

    const item = items.find(i => i.id === button.dataset.id);
    if (!item) return;

    if (button.dataset.action === 'edit') {
        openEditor(item);
        return;
    }

    button.disabled = true;

    try {
        if (button.dataset.action === 'delete') {
            if (!confirm('Permanently delete this item?')) return;

            const { error } = await supabase
                .from(tables[page])
                .delete()
                .eq('id', item.id)
                .select('id')
                .single();

            if (error) throw error;

            notify('Item deleted.');

        } else if (button.dataset.action === 'toggle') {
            let changes;

            if (page === 'gallery') {
                changes = { is_visible: !item.is_visible };
            } else {
                const publish = item.status !== 'published';

                changes = {
                    status: publish ? 'published' : 'draft'
                };

                if (page === 'blogs') {
                    changes.published_at = publish
                        ? item.published_at || new Date().toISOString()
                        : null;
                }
            }

            await saveRecord(changes, item.id);
            notify('Visibility updated.');
        }

        await loadRecords();

    } catch (error) {
        notify(error.message, true);
    } finally {
        button.disabled = false;
    }
});

async function loadSettings() {
    const { data: admin, error } = await supabase
        .from('cms_admins')
        .select('full_name')
        .eq('user_id', user.id)
        .single();

    if (error) {
        notify(error.message, true);
        return;
    }

    records.innerHTML = `
        <div class="settings-card">
            <span class="eyebrow">YOUR ACCOUNT</span>
            <h2>Account information</h2>
            <p><strong>Name:</strong> ${escape(admin.full_name)}</p>
            <p><strong>Email:</strong> ${escape(user.email)}</p>
            <p><strong>Role:</strong> Website administrator</p>
        </div>

        <div class="settings-card">
            <span class="eyebrow">SECURITY</span>
            <h2>Change password</h2>

            <form id="password-form" class="editor-form">
                <label>Current password
                    <input type="password" name="current"
                        autocomplete="current-password" required>
                </label>
                <label>New password
                    <input type="password" name="password"
                        minlength="12" autocomplete="new-password" required>
                </label>
                <label>Confirm new password
                    <input type="password" name="confirm"
                        minlength="12" autocomplete="new-password" required>
                </label>
                <button class="button primary" type="submit">
                    Update password
                </button>
            </form>
        </div>

        <div class="settings-card">
            <span class="eyebrow">YOUR WEBSITE</span>
            <h2>Moray Tours</h2>
            <a class="button secondary"
                href="../index.html" target="_blank" rel="noopener">
                View website ↗
            </a>
        </div>`;

    document.getElementById('password-form')
        .addEventListener('submit', async event => {
            event.preventDefault();

            const form = event.target;
            const password = form.elements.password.value;
            const button = form.querySelector('button');

            if (password !== form.elements.confirm.value) {
                notify('Passwords do not match.', true);
                return;
            }

            button.disabled = true;

            try {
                const { error: authError } =
                    await supabase.auth.signInWithPassword({
                        email: user.email,
                        password: form.elements.current.value
                    });

                if (authError) throw authError;

                const { error } = await supabase.auth.updateUser({
                    password
                });

                if (error) throw error;

                form.reset();
                notify('Your password has been updated.');

            } catch (error) {
                notify(error.message, true);
            } finally {
                button.disabled = false;
            }
        });
}

async function initialise() {
    user = await requireAdmin();
    if (!user) return;

    document.getElementById('loading-screen').hidden = true;
    document.getElementById('cms-layout').hidden = false;

    document.getElementById('logout-button')
        .addEventListener('click', signOut);

    if (page === 'settings') {
        await loadSettings();
        return;
    }

    document.getElementById('new-button')
        .addEventListener('click', () => openEditor());

    await loadRecords();

    if (new URLSearchParams(location.search).has('new')) {
        openEditor();
    }
}

initialise();
