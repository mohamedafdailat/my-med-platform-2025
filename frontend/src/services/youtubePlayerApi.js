let apiRequest;

export const loadYouTubePlayer = () => {
  if (window.YT?.Player) return Promise.resolve(window.YT.Player);
  if (apiRequest) return apiRequest;

  apiRequest = new Promise((resolve) => {
    const script = document.createElement('script');
    const previousReady = window.onYouTubeIframeAPIReady;
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;

    const finish = (Player) => {
      window.clearTimeout(timeout);
      script.removeEventListener('error', handleError);
      if (window.onYouTubeIframeAPIReady === handleReady) window.onYouTubeIframeAPIReady = previousReady;
      if (!Player) script.remove();
      resolve(Player);
    };
    const handleError = () => finish(null);
    const handleReady = () => {
      finish(window.YT?.Player);
      previousReady?.call(window);
    };

    const timeout = window.setTimeout(handleError, 5000);
    script.addEventListener('error', handleError);
    window.onYouTubeIframeAPIReady = handleReady;
    document.head.appendChild(script);
  }).then((Player) => {
    if (!Player) apiRequest = undefined;
    return Player;
  });

  return apiRequest;
};
