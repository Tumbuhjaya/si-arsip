// Share Modal - Ultra-safe implementation
(function() {
    function initShareModal() {
        var shareModal = document.getElementById('shareModal');
        if (!shareModal) return;
        
        var shareBtn = document.getElementById('shareBtn');
        var closeShareModal = document.getElementById('closeShareModal');
        
        if (shareBtn) {
            shareBtn.addEventListener('click', function(e) {
                e.preventDefault();
                shareModal.style.display = 'block';
                document.body.classList.add('modal-open');
            });
        }
        
        if (closeShareModal) {
            closeShareModal.addEventListener('click', function() {
                shareModal.style.display = 'none';
                document.body.classList.remove('modal-open');
            });
        }
        
        window.addEventListener('click', function(e) {
            if (e.target === shareModal) {
                shareModal.style.display = 'none';
                document.body.classList.remove('modal-open');
            }
        });
        
        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape' && shareModal.style.display === 'block') {
                shareModal.style.display = 'none';
                document.body.classList.remove('modal-open');
            }
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initShareModal);
    } else {
        setTimeout(initShareModal, 0);
    }
})();
