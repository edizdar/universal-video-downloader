javascript:(function(){
  if(window.__videoDownloaderLoaded) {
    window.__videoDownloaderOpen();
  } else {
    const s=document.createElement('script');
    s.src='https://cdn.example.com/bookmarklet/bookmarklet_core.js'; // Replace with hosted URL or local server path
    document.body.appendChild(s);
  }
})();
