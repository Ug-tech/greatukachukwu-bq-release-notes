document.addEventListener('DOMContentLoaded', () => {
    // State management
    let state = {
        notes: [],
        meta: {},
        activeFilters: {
            search: '',
            categories: new Set(),
            year: 'all',
            month: 'all'
        }
    };

    // UI Elements
    const elements = {
        refreshBtn: document.getElementById('btn-refresh'),
        lastFetchedText: document.getElementById('last-fetched-time'),
        statsTotal: document.getElementById('stat-total'),
        statsFeatures: document.getElementById('stat-features'),
        statsIssues: document.getElementById('stat-issues'),
        statsAnnouncements: document.getElementById('stat-announcements'),
        searchInput: document.getElementById('search-input'),
        searchClearBtn: document.getElementById('search-clear-btn'),
        categoryFilterList: document.getElementById('category-filter-list'),
        yearFilter: document.getElementById('year-filter'),
        monthFilter: document.getElementById('month-filter'),
        resetFiltersBtn: document.getElementById('btn-reset-filters'),
        notesFeedContainer: document.getElementById('notes-feed-container'),
        notesCountBadge: document.getElementById('notes-count-badge'),
        activeFiltersBar: document.getElementById('active-filters-bar'),
        activeFiltersChips: document.getElementById('active-filters-chips'),
        clearChipsLink: document.getElementById('clear-chips-link'),
        noteModal: document.getElementById('note-modal'),
        modalDate: document.getElementById('modal-date'),
        modalCategory: document.getElementById('modal-category'),
        modalBody: document.getElementById('modal-body-content'),
        modalCloseBtn: document.getElementById('modal-close-btn'),
        modalCopyBtn: document.getElementById('modal-copy-btn'),
        modalGcpLink: document.getElementById('modal-gcp-link'),
        toastContainer: document.getElementById('toast-container')
    };

    // Initialize application
    init();

    async function init() {
        setupEventListeners();
        await fetchNotes();
        handleUrlHash();
    }

    // Set up event listeners
    function setupEventListeners() {
        // Refresh Button
        elements.refreshBtn.addEventListener('click', async () => {
            const icon = elements.refreshBtn.querySelector('.spinner-icon');
            icon.classList.add('spinning');
            elements.refreshBtn.disabled = true;
            
            showToast('Fetching latest BigQuery release notes...', 'info');
            await fetchNotes(true);
            
            icon.classList.remove('spinning');
            elements.refreshBtn.disabled = false;
        });

        // Search Input
        elements.searchInput.addEventListener('input', (e) => {
            state.activeFilters.search = e.target.value.trim().toLowerCase();
            if (state.activeFilters.search.length > 0) {
                elements.searchClearBtn.style.display = 'block';
            } else {
                elements.searchClearBtn.style.display = 'none';
            }
            renderNotes();
            updateActiveFiltersBar();
        });

        // Clear Search Button
        elements.searchClearBtn.addEventListener('click', () => {
            elements.searchInput.value = '';
            state.activeFilters.search = '';
            elements.searchClearBtn.style.display = 'none';
            renderNotes();
            updateActiveFiltersBar();
            elements.searchInput.focus();
        });

        // Reset Filters Button
        elements.resetFiltersBtn.addEventListener('click', resetFilters);
        elements.clearChipsLink.addEventListener('click', resetFilters);

        // Timeline Filters
        elements.yearFilter.addEventListener('change', (e) => {
            state.activeFilters.year = e.target.value;
            state.activeFilters.month = 'all'; // Reset month when year changes
            populateMonthFilter();
            renderNotes();
            updateActiveFiltersBar();
        });

        elements.monthFilter.addEventListener('change', (e) => {
            state.activeFilters.month = e.target.value;
            renderNotes();
            updateActiveFiltersBar();
        });

        // Modal Close Events
        elements.modalCloseBtn.addEventListener('click', closeModal);
        elements.noteModal.addEventListener('click', (e) => {
            if (e.target === elements.noteModal) closeModal();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && elements.noteModal.classList.contains('active')) {
                closeModal();
            }
        });

        // Copy note link in modal
        elements.modalCopyBtn.addEventListener('click', () => {
            const noteId = elements.modalCopyBtn.getAttribute('data-note-id');
            if (noteId) {
                const shareUrl = `${window.location.origin}${window.location.pathname}#${noteId}`;
                copyToClipboard(shareUrl, 'Link copied to clipboard!');
            }
        });
    }

    // Reset all filters to default state
    function resetFilters() {
        state.activeFilters.search = '';
        state.activeFilters.categories.clear();
        state.activeFilters.year = 'all';
        state.activeFilters.month = 'all';

        elements.searchInput.value = '';
        elements.searchClearBtn.style.display = 'none';
        elements.yearFilter.value = 'all';
        populateMonthFilter();

        // Update active class on category buttons
        const catButtons = elements.categoryFilterList.querySelectorAll('.cat-filter-btn');
        catButtons.forEach(btn => btn.classList.remove('active'));

        renderNotes();
        updateActiveFiltersBar();
        showToast('All filters cleared', 'info');
    }

    // Fetch release notes data from backend API
    async function fetchNotes(forceRefresh = false) {
        try {
            renderSkeletons();
            const url = forceRefresh ? '/api/notes?refresh=true' : '/api/notes';
            const response = await fetch(url);
            
            if (!response.ok) throw new Error('API request failed');
            
            const data = await response.json();
            state.notes = data.notes;
            state.meta = data.meta;

            // Render components
            elements.lastFetchedText.textContent = state.meta.last_fetched_str || 'Recently';
            
            animateStats();
            populateCategoryFilters();
            populateYearFilter();
            populateMonthFilter();
            renderNotes();
            updateActiveFiltersBar();

            if (forceRefresh) {
                showToast('Release notes successfully updated!', 'success');
            }
        } catch (error) {
            console.error('Error fetching notes:', error);
            showToast('Failed to retrieve release notes feed.', 'error');
            renderEmptyState('Failed to fetch data. Please check your network connection.');
        }
    }

    // Render loading skeletons while fetching data
    function renderSkeletons() {
        elements.notesFeedContainer.innerHTML = `
            <div class="note-card-skeleton"></div>
            <div class="note-card-skeleton"></div>
            <div class="note-card-skeleton"></div>
        `;
        elements.categoryFilterList.innerHTML = `
            <div class="category-skeleton"></div>
            <div class="category-skeleton"></div>
            <div class="category-skeleton"></div>
        `;
    }

    // Populate category sidebar filters dynamically
    function populateCategoryFilters() {
        // Count entries per category
        const catCounts = {};
        state.notes.forEach(note => {
            const cat = note.category;
            catCounts[cat] = (catCounts[cat] || 0) + 1;
        });

        // Clear filter list
        elements.categoryFilterList.innerHTML = '';

        // Add Category buttons
        Object.entries(catCounts)
            .sort((a, b) => b[1] - a[1]) // Sort by count descending
            .forEach(([category, count]) => {
                const btn = document.createElement('button');
                btn.className = 'cat-filter-btn';
                btn.dataset.category = category;
                if (state.activeFilters.categories.has(category)) {
                    btn.classList.add('active');
                }

                btn.innerHTML = `
                    <span>${category}</span>
                    <span class="cat-count">${count}</span>
                `;

                btn.addEventListener('click', () => {
                    toggleCategoryFilter(category, btn);
                });

                elements.categoryFilterList.appendChild(btn);
            });
    }

    // Toggle category filter state
    function toggleCategoryFilter(category, buttonEl) {
        if (state.activeFilters.categories.has(category)) {
            state.activeFilters.categories.delete(category);
            buttonEl.classList.remove('active');
        } else {
            state.activeFilters.categories.add(category);
            buttonEl.classList.add('active');
        }
        renderNotes();
        updateActiveFiltersBar();
    }

    // Populate Year dropdown filter
    function populateYearFilter() {
        const years = [...new Set(state.notes.map(note => note.year))].filter(y => y && y !== 'Unknown');
        years.sort((a, b) => b - a); // Sort years descending

        // Save selected value
        const prevVal = elements.yearFilter.value;
        elements.yearFilter.innerHTML = '<option value="all">All Years</option>';
        
        years.forEach(year => {
            const opt = document.createElement('option');
            opt.value = year;
            opt.textContent = year;
            elements.yearFilter.appendChild(opt);
        });

        if (years.includes(prevVal)) {
            elements.yearFilter.value = prevVal;
        } else {
            elements.yearFilter.value = 'all';
            state.activeFilters.year = 'all';
        }
    }

    // Populate Month dropdown filter based on selected Year
    function populateMonthFilter() {
        const selectedYear = state.activeFilters.year;
        
        if (selectedYear === 'all') {
            elements.monthFilter.innerHTML = '<option value="all">All Months</option>';
            elements.monthFilter.disabled = true;
            state.activeFilters.month = 'all';
            return;
        }

        // Get months available for this year
        const notesInYear = state.notes.filter(note => note.year === selectedYear);
        const months = [...new Set(notesInYear.map(note => note.month))].filter(m => m && m !== 'Unknown');
        
        // Month sorting index map
        const monthIndices = {
            'January': 0, 'February': 1, 'March': 2, 'April': 3, 'May': 4, 'June': 5,
            'July': 6, 'August': 7, 'September': 8, 'October': 9, 'November': 10, 'December': 11
        };
        months.sort((a, b) => monthIndices[b] - monthIndices[a]); // Sort chronologically descending

        const prevVal = elements.monthFilter.value;
        elements.monthFilter.innerHTML = '<option value="all">All Months</option>';
        elements.monthFilter.disabled = false;
        
        months.forEach(month => {
            const opt = document.createElement('option');
            opt.value = month;
            opt.textContent = month;
            elements.monthFilter.appendChild(opt);
        });

        if (months.includes(prevVal)) {
            elements.monthFilter.value = prevVal;
            state.activeFilters.month = prevVal;
        } else {
            elements.monthFilter.value = 'all';
            state.activeFilters.month = 'all';
        }
    }

    // Animate stats counter fields
    function animateStats() {
        const total = state.notes.length;
        const features = state.notes.filter(note => note.category.toLowerCase() === 'feature').length;
        const issues = state.notes.filter(note => {
            const cat = note.category.toLowerCase();
            return cat === 'issue' || cat === 'deprecation';
        }).length;
        const announcements = state.notes.filter(note => note.category.toLowerCase() === 'announcement').length;

        animateCounter(elements.statsTotal, total);
        animateCounter(elements.statsFeatures, features);
        animateCounter(elements.statsIssues, issues);
        animateCounter(elements.statsAnnouncements, announcements);
    }

    // Clean animation helper for count ups
    function animateCounter(element, targetValue) {
        if (!element) return;
        const duration = 800; // ms
        const start = 0;
        const stepTime = Math.abs(Math.floor(duration / targetValue)) || 20;
        
        if (targetValue === 0) {
            element.textContent = '0';
            return;
        }
        
        let current = start;
        const step = () => {
            const increment = Math.ceil(targetValue / (duration / stepTime));
            current += increment;
            if (current >= targetValue) {
                element.textContent = targetValue;
            } else {
                element.textContent = current;
                setTimeout(step, stepTime);
            }
        };
        
        step();
    }

    // Filter, process and render the notes list
    function renderNotes() {
        const filtered = getFilteredNotes();
        elements.notesFeedContainer.innerHTML = '';
        elements.notesCountBadge.textContent = `${filtered.length} update${filtered.length !== 1 ? 's' : ''}`;

        if (filtered.length === 0) {
            renderEmptyState('No updates match your current filters. Try searching for other terms or resetting filters.');
            return;
        }

        filtered.forEach((note, index) => {
            const card = document.createElement('div');
            // Add specific style category class
            const cleanCat = note.category.toLowerCase().replace(/[^a-z0-9]/g, '');
            card.className = `note-card cat-${cleanCat}`;
            card.id = note.id;
            card.style.animationDelay = `${Math.min(index * 0.05, 0.4)}s`;

            // Highlight search text inside content if active
            let displayContent = note.content;
            if (state.activeFilters.search) {
                displayContent = highlightSearchTerm(displayContent, state.activeFilters.search);
            }

            card.innerHTML = `
                <div class="note-card-meta">
                    <span class="note-date">
                        <i class="fa-regular fa-calendar"></i> ${note.date}
                    </span>
                    <span class="badge badge-${cleanCat}">${note.category}</span>
                </div>
                <div class="note-content">
                    ${displayContent}
                </div>
                <div class="note-actions">
                    <span class="card-link link-share" title="Copy sharing link">
                        <i class="fa-solid fa-share-nodes"></i> Share
                    </span>
                    <span class="card-link link-details" title="Expand release note">
                        <i class="fa-solid fa-expand"></i> Expand
                    </span>
                    <a href="${note.link}" target="_blank" rel="noopener noreferrer" class="card-link link-docs" title="View official documentation">
                        <i class="fa-solid fa-arrow-up-right-from-square"></i> Docs
                    </a>
                </div>
            `;

            // Card click handlers
            card.querySelector('.link-details').addEventListener('click', (e) => {
                e.stopPropagation();
                openModal(note);
            });
            card.addEventListener('click', (e) => {
                // Ignore clicks on links or copy share to prevent accidental opens
                if (e.target.tagName !== 'A' && !e.target.closest('.link-share') && !e.target.closest('.link-docs')) {
                    openModal(note);
                }
            });

            // Share link click handler
            card.querySelector('.link-share').addEventListener('click', (e) => {
                e.stopPropagation();
                const shareUrl = `${window.location.origin}${window.location.pathname}#${note.id}`;
                copyToClipboard(shareUrl, 'Link copied to clipboard!');
                highlightCard(note.id);
            });

            elements.notesFeedContainer.appendChild(card);
        });
    }

    // Helper to get notes array after applying all active filters
    function getFilteredNotes() {
        return state.notes.filter(note => {
            // 1. Search Query filter (matches category or content text)
            if (state.activeFilters.search) {
                const text = (note.category + ' ' + note.content).toLowerCase();
                if (!text.includes(state.activeFilters.search)) return false;
            }

            // 2. Category selection filter
            if (state.activeFilters.categories.size > 0) {
                if (!state.activeFilters.categories.has(note.category)) return false;
            }

            // 3. Year filter
            if (state.activeFilters.year !== 'all') {
                if (note.year !== state.activeFilters.year) return false;
            }

            // 4. Month filter
            if (state.activeFilters.month !== 'all') {
                if (note.month !== state.activeFilters.month) return false;
            }

            return true;
        });
    }

    // Render an empty state view
    function renderEmptyState(message) {
        elements.notesFeedContainer.innerHTML = `
            <div class="feed-empty-state">
                <i class="fa-solid fa-filter-circle-xmark empty-icon"></i>
                <h3>No Results Found</h3>
                <p>${message}</p>
                <button id="empty-state-reset" class="btn btn-secondary">
                    <i class="fa-solid fa-arrows-rotate"></i> Reset Filters
                </button>
            </div>
        `;

        const resetBtn = document.getElementById('empty-state-reset');
        if (resetBtn) {
            resetBtn.addEventListener('click', resetFilters);
        }
    }

    // Highlight matches for query term inside HTML content string safely
    function highlightSearchTerm(htmlContent, term) {
        if (!term) return htmlContent;
        
        // Escape term regex characters
        const escapedTerm = term.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
        
        // Match terms that are outside of HTML tags (to avoid matching link hrefs or tag names)
        const regex = new RegExp(`(?<!<[^>]*)(${escapedTerm})`, 'gi');
        
        return htmlContent.replace(regex, '<mark class="search-highlight">$1</mark>');
    }

    // Render active filters bar at the top of the feed list
    function updateActiveFiltersBar() {
        const hasFilters = state.activeFilters.search || 
                           state.activeFilters.categories.size > 0 || 
                           state.activeFilters.year !== 'all' || 
                           state.activeFilters.month !== 'all';

        if (!hasFilters) {
            elements.activeFiltersBar.style.display = 'none';
            return;
        }

        elements.activeFiltersChips.innerHTML = '';
        elements.activeFiltersBar.style.display = 'flex';

        // 1. Search Chip
        if (state.activeFilters.search) {
            createFilterChip(`Search: "${state.activeFilters.search}"`, () => {
                elements.searchInput.value = '';
                state.activeFilters.search = '';
                elements.searchClearBtn.style.display = 'none';
                renderNotes();
                updateActiveFiltersBar();
            });
        }

        // 2. Category Chips
        state.activeFilters.categories.forEach(cat => {
            createFilterChip(`Category: ${cat}`, () => {
                state.activeFilters.categories.delete(cat);
                const btn = elements.categoryFilterList.querySelector(`[data-category="${cat}"]`);
                if (btn) btn.classList.remove('active');
                renderNotes();
                updateActiveFiltersBar();
            });
        });

        // 3. Year/Month Chip
        if (state.activeFilters.year !== 'all') {
            let label = `Year: ${state.activeFilters.year}`;
            if (state.activeFilters.month !== 'all') {
                label = `Time: ${state.activeFilters.month} ${state.activeFilters.year}`;
            }
            createFilterChip(label, () => {
                state.activeFilters.year = 'all';
                state.activeFilters.month = 'all';
                elements.yearFilter.value = 'all';
                populateMonthFilter();
                renderNotes();
                updateActiveFiltersBar();
            });
        }
    }

    // Helper to create a removable filter chip
    function createFilterChip(text, onRemove) {
        const chip = document.createElement('div');
        chip.className = 'filter-chip';
        chip.innerHTML = `
            <span>${text}</span>
            <i class="fa-solid fa-xmark"></i>
        `;
        chip.querySelector('i').addEventListener('click', onRemove);
        elements.activeFiltersChips.appendChild(chip);
    }

    // Modal Control System
    function openModal(note) {
        const cleanCat = note.category.toLowerCase().replace(/[^a-z0-9]/g, '');
        
        elements.modalDate.textContent = note.date;
        elements.modalCategory.textContent = note.category;
        
        // Reset category badge styling
        elements.modalCategory.className = `badge badge-${cleanCat}`;
        
        // Populate HTML body
        elements.modalBody.innerHTML = note.content;
        
        // Setup details buttons
        elements.modalCopyBtn.setAttribute('data-note-id', note.id);
        elements.modalGcpLink.href = note.link;
        
        elements.noteModal.classList.add('active');
        document.body.style.overflow = 'hidden'; // Lock background scroll
    }

    function closeModal() {
        elements.noteModal.classList.remove('active');
        document.body.style.overflow = ''; // Unlock background scroll
    }

    // Highlight a note card temporarily (useful for sharing urls)
    function highlightCard(cardId) {
        const card = document.getElementById(cardId);
        if (card) {
            card.classList.add('card-highlight');
            setTimeout(() => {
                card.classList.remove('card-highlight');
            }, 2500);
        }
    }

    // Handle Url anchor hash navigation (#note-...)
    function handleUrlHash() {
        const hash = window.location.hash;
        if (hash && hash.startsWith('#note-')) {
            const noteId = hash.substring(1);
            
            // Wait slightly for DOM to render if needed
            setTimeout(() => {
                const card = document.getElementById(noteId);
                if (card) {
                    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    highlightCard(noteId);
                    
                    // Also open details modal automatically for shared link
                    const note = state.notes.find(n => n.id === noteId);
                    if (note) {
                        openModal(note);
                    }
                }
            }, 500);
        }
    }

    // Copy to clipboard with UI Toast helper
    function copyToClipboard(text, successMessage) {
        navigator.clipboard.writeText(text).then(() => {
            showToast(successMessage, 'success');
        }).catch(err => {
            console.error('Clipboard copy failed:', err);
            // Fallback for older browsers or non-secure contexts
            const textarea = document.createElement('textarea');
            textarea.value = text;
            textarea.style.position = 'fixed';
            textarea.style.opacity = '0';
            document.body.appendChild(textarea);
            textarea.select();
            try {
                document.execCommand('copy');
                showToast(successMessage, 'success');
            } catch (fallbackErr) {
                showToast('Failed to copy link automatically.', 'error');
            }
            document.body.removeChild(textarea);
        });
    }

    // Custom Toast Notification System
    function showToast(message, type = 'success') {
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        
        let iconClass = 'fa-circle-check';
        if (type === 'error') iconClass = 'fa-triangle-exclamation';
        if (type === 'info') iconClass = 'fa-circle-info';

        toast.innerHTML = `
            <i class="fa-solid ${iconClass}"></i>
            <span>${message}</span>
        `;
        
        elements.toastContainer.appendChild(toast);
        
        // Remove toast after duration
        setTimeout(() => {
            toast.style.animation = 'toast-in 0.3s ease reverse both';
            setTimeout(() => {
                toast.remove();
            }, 300);
        }, 3500);
    }
});
