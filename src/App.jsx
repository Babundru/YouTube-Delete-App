import React, { useState, useEffect, useCallback } from 'react';
import { Youtube, Trash2, LogIn, LogOut, CheckCircle2, AlertCircle, Settings, Loader2, Info, Lock, Clock } from 'lucide-react';

// Component for Quota Countdown
const QuotaCountdown = () => {
  const [timeLeft, setTimeLeft] = useState('');

  useEffect(() => {
    const calculateTimeLeft = () => {
      // YouTube Quota resets at Midnight PT
      // We'll use Intl to get current time in PT
      const now = new Date();
      
      const ptTimeStr = now.toLocaleString("en-US", { timeZone: "America/Los_Angeles" });
      const ptDate = new Date(ptTimeStr);
      
      const ptMidnight = new Date(ptTimeStr);
      ptMidnight.setHours(24, 0, 0, 0); // Next midnight PT
      
      const diffMs = ptMidnight.getTime() - ptDate.getTime();
      
      const hours = Math.floor(diffMs / (1000 * 60 * 60));
      const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diffMs % (1000 * 60)) / 1000);
      
      return `${hours}h ${minutes}m ${seconds}s`;
    };

    const timer = setInterval(() => {
      setTimeLeft(calculateTimeLeft());
    }, 1000);

    setTimeLeft(calculateTimeLeft());
    return () => clearInterval(timer);
  }, []);

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', justifyContent: 'center', marginTop: '1rem', color: 'var(--accent-color)', fontWeight: 600, fontSize: '1.1rem' }}>
      <Clock size={20} />
      <span>Quota resets in: {timeLeft}</span>
    </div>
  );
};

function App() {
  const [accessToken, setAccessToken] = useState(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [videos, setVideos] = useState([]);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [userProfile, setUserProfile] = useState(null);
  const [channelInfo, setChannelInfo] = useState(null);
  const [apiError, setApiError] = useState(null);

  // Auto-login on mount
  useEffect(() => {
    const checkSession = async () => {
      setLoading(true);
      setStatusMessage('Checking for existing session...');
      try {
        const tokens = await window.electronAPI.checkAuth();
        if (tokens && tokens.access_token) {
          setAccessToken(tokens.access_token);
          setIsLoggedIn(true);
          await fetchUserProfile(tokens.access_token);
          await fetchVideos(tokens.access_token);
        }
      } catch (err) {
        console.error('Session check failed', err);
      } finally {
        setLoading(false);
        setStatusMessage('');
      }
    };
    checkSession();
  }, []);

  const fetchUserProfile = async (token) => {
    try {
      const resp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await resp.json();
      setUserProfile({ 
        name: data.name, 
        avatar: data.picture,
        email: data.email 
      });
    } catch (err) {
      console.error('Profile fetch failed', err);
    }
  };

  const fetchVideos = async (token) => {
    setLoading(true);
    setApiError(null);
    let allVideos = [];
    let pageToken = '';

    try {
      setStatusMessage('Locating your channel...');
      
      const channelResp = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet,contentDetails&mine=true', {
        headers: { Authorization: `Bearer ${token}` }
      });
      const channelData = await channelResp.json();
      
      if (!channelResp.ok) {
        setApiError(channelData.error);
        setLoading(false);
        return;
      }

      if (!channelData.items?.length) {
        setVideos([]);
        setChannelInfo({ title: 'No Channel Found', customUrl: 'Check Identity' });
        setLoading(false);
        return;
      }

      const channel = channelData.items[0];
      setChannelInfo({
        title: channel.snippet.title,
        customUrl: channel.snippet.customUrl || channel.id,
        avatar: channel.snippet.thumbnails.default?.url
      });

      const uploadsPlaylistId = channel.contentDetails.relatedPlaylists.uploads;

      do {
        setStatusMessage(`Fetching videos... (${allVideos.length} found)`);
        const url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&maxResults=50&playlistId=${uploadsPlaylistId}${pageToken ? `&pageToken=${pageToken}` : ''}`;
        
        const playlistResp = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const playlistData = await playlistResp.json();

        if (!playlistResp.ok) {
          setApiError(playlistData.error);
          break;
        }

        if (!playlistData.items || playlistData.items.length === 0) break;

        const videoList = playlistData.items.map(item => ({
          id: item.contentDetails.videoId,
          title: item.snippet.title,
          thumbnail: item.snippet.thumbnails.medium?.url || item.snippet.thumbnails.default?.url,
          publishedAt: new Date(item.snippet.publishedAt).toLocaleDateString(),
        }));

        allVideos = [...allVideos, ...videoList];
        pageToken = playlistData.nextPageToken || '';
      } while (pageToken);

      setVideos(allVideos);
    } catch (err) {
      console.error('Video fetch failed', err);
      if (err.status === 401) {
        handleLogout();
      }
    } finally {
      setLoading(false);
      setStatusMessage('');
    }
  };

  const handleLogin = async () => {
    setLoading(true);
    setStatusMessage('Waiting for browser login...');
    setApiError(null);
    try {
      const tokens = await window.electronAPI.login();
      if (tokens && tokens.access_token) {
        setAccessToken(tokens.access_token);
        setIsLoggedIn(true);
        fetchUserProfile(tokens.access_token);
        fetchVideos(tokens.access_token);
      }
    } catch (err) {
      console.error('Auth failed', err);
      alert('Authentication failed.');
    } finally {
      setLoading(false);
      setStatusMessage('');
    }
  };

  const handleLogout = async () => {
    await window.electronAPI.logout();
    setIsLoggedIn(false);
    setAccessToken(null);
    setVideos([]);
    setSelectedIds(new Set());
    setUserProfile(null);
    setChannelInfo(null);
    setApiError(null);
  };

  const toggleSelection = (id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDelete = async () => {
    if (selectedIds.size === 0) return;
    
    if (window.confirm(`WARNING: You are about to PERMANENTLY delete ${selectedIds.size} videos. This cannot be undone. Proceed?`)) {
      setLoading(true);
      let count = 0;
      const idsToDelete = Array.from(selectedIds);
      
      for (const id of idsToDelete) {
        setStatusMessage(`Deleting video ${++count} of ${idsToDelete.length}...`);
        try {
          const resp = await fetch(`https://www.googleapis.com/youtube/v3/videos?id=${id}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${accessToken}` }
          });
          
          if (!resp.ok) {
             const data = await resp.json();
             if (data.error?.errors?.[0]?.reason === 'quotaExceeded') {
               setApiError(data.error);
               setLoading(false);
               setStatusMessage('');
               return;
             }
          }

          if (resp.ok) {
            setVideos(prev => prev.filter(v => v.id !== id));
            setSelectedIds(prev => {
              const next = new Set(prev);
              next.delete(id);
              return next;
            });
          }
        } catch (err) {
          console.error(`Error deleting ${id}:`, err);
        }
      }
      
      setLoading(false);
      setStatusMessage('');
      alert('Bulk deletion process completed.');
    }
  };

  const isQuotaError = apiError?.errors?.[0]?.reason === 'quotaExceeded';

  return (
    <div className="app-container animate-fade-in">
      <div className="bg-glow" />
      
      <header>
        <a href="#" className="logo" onClick={(e) => e.preventDefault()}>
          <Youtube size={32} />
          <span>Tube</span>Clean
        </a>
        
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
          {isLoggedIn ? (
            <>
              {selectedIds.size > 0 && (
                <button className="btn btn-danger animate-fade-in" onClick={handleDelete} disabled={loading}>
                  <Trash2 size={18} />
                  Delete {selectedIds.size}
                </button>
              )}
              <div className="user-profile" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.25rem 1.25rem', background: 'var(--card-bg)', borderRadius: '20px', border: '1px solid var(--glass-border)' }}>
                {channelInfo?.avatar ? (
                   <img src={channelInfo.avatar} alt="Avatar" style={{ width: 28, height: 28, borderRadius: '50%' }} />
                ) : userProfile?.avatar && (
                  <img src={userProfile.avatar} alt="Avatar" style={{ width: 28, height: 28, borderRadius: '50%' }} />
                )}
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontSize: '0.85rem', fontWeight: 600, lineHeight: 1 }}>{channelInfo?.title || userProfile?.name || 'Authorized'}</span>
                  <span style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>{userProfile?.email || 'Connected'}</span>
                </div>
              </div>
              <button className="btn" onClick={handleLogout} title="Logout">
                <LogOut size={18} />
              </button>
            </>
          ) : (
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button className="btn btn-primary" onClick={handleLogin}>
                <LogIn size={18} />
                Login with Google
              </button>
            </div>
          )}
        </div>
      </header>

      <main>
        {!isLoggedIn ? (
          <div className="empty-state">
            <Youtube size={64} color="var(--accent-color)" style={{ marginBottom: '1.5rem' }} />
            <h1>Clean up your Channel</h1>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem', maxWidth: '500px', margin: '0 auto 1.5rem' }}>
              Connect your YouTube account to easily delete multiple videos. Using your provided credentials.
            </p>
            <button className="btn btn-primary" style={{ margin: '0 auto' }} onClick={handleLogin}>
              <LogIn size={20} />
              Get Started
            </button>
          </div>
        ) : apiError ? (
          <div className="empty-state" style={{ textAlign: 'center' }}>
            {isQuotaError ? <Lock size={48} color="#f59e0b" style={{ marginBottom: '1.25rem' }} /> : <AlertCircle size={48} color="var(--accent-color)" style={{ marginBottom: '1.25rem' }} />}
            <h3>{isQuotaError ? 'Daily Limit Reached' : 'API Error Encountered'}</h3>
            <div style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)', borderRadius: '12px', padding: '1.5rem', marginTop: '1.5rem', maxWidth: '500px', margin: '1.5rem auto' }}>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '1rem' }}>
                {isQuotaError 
                  ? "YouTube limits how many API actions (like listing and deleting videos) you can perform each day. You've hit today's limit."
                  : `YouTube API returned an error: ${apiError.message || 'Unknown error'}`}
              </p>
              
              {isQuotaError && <QuotaCountdown />}

              {isQuotaError && (
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', textAlign: 'left', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '1.5rem', marginTop: '1.5rem' }}>
                  <Info size={14} style={{ marginRight: '8px' }} />
                  <b>Wait 24 hours:</b> Google resets these quotas daily at midnight Pacific Time. 
                  <br/><br/>
                  <b>Tip:</b> If you need to delete more immediately, you can create a new project in the Google Cloud Console and update your <code>client_secrets.json</code>.
                </p>
              )}
              <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center', marginTop: '1.5rem' }}>
                <button className="btn" onClick={() => fetchVideos(accessToken)}>
                  <Loader2 size={16} /> Try Again
                </button>
                <button className="btn btn-primary" onClick={handleLogout}>
                   Switch Account
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2.5rem' }}>
              <div>
                <h2>Your Videos</h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.25rem' }}>Select videos to permanently remove them.</p>
              </div>
              <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                {videos.length > 0 && (
                  <button className="btn" style={{ fontSize: '0.85rem' }} onClick={() => setSelectedIds(new Set(videos.map(v => v.id)))}>
                    Select All
                  </button>
                )}
                <span style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', padding: '0.5rem 1rem', background: 'var(--card-bg)', borderRadius: '10px' }}>
                  {videos.length} videos found
                </span>
                <button className="btn" style={{ padding: '0.5rem' }} onClick={() => fetchVideos(accessToken)} title="Refresh">
                  <Loader2 size={16} className={loading && !videos.length ? 'animate-spin' : ''} />
                </button>
              </div>
            </div>

            {loading && videos.length === 0 ? (
               <div className="video-grid">
                 {[1,2,3,4,5,6].map(i => (
                   <div key={i} className="video-card skeleton" style={{ height: '220px' }}></div>
                 ))}
               </div>
            ) : videos.length > 0 ? (
              <div className="video-grid">
                {videos.map(video => (
                  <div 
                    key={video.id} 
                    className={`video-card ${selectedIds.has(video.id) ? 'selected' : ''}`}
                    onClick={() => toggleSelection(video.id)}
                  >
                    <img src={video.thumbnail} alt={video.title} className="video-card-thumbnail" />
                    <div className="selection-indicator">
                      {selectedIds.has(video.id) && <CheckCircle2 size={16} color="white" />}
                    </div>
                    <div className="video-card-content">
                      <div className="video-title">{video.title}</div>
                      <div className="video-meta">ID: {video.id} • {video.publishedAt}</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-state" style={{ textAlign: 'center' }}>
                <CheckCircle2 size={48} color="#10b981" style={{ marginBottom: '1.25rem' }} />
                <h3>No Videos Found</h3>
                <div style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)', borderRadius: '12px', padding: '1.5rem', marginTop: '1.5rem', maxWidth: '500px', margin: '1.5rem auto' }}>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '1rem' }}>
                    Authenticated as: <b>{userProfile?.email}</b>
                  </p>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', textAlign: 'left', lineHeight: '1.5' }}>
                    <Info size={14} style={{ marginRight: '8px' }} />
                    <b>Brand Accounts:</b> If you don't see your channel (@BabsGDReal), you likely picked your main Google account during login. 
                    <br/><br/>
                    <b>Fix:</b> Logout and when you log back in, choose <b>"BabsGDReal"</b> (should have your logo) from the list.
                  </p>
                  <button className="btn btn-primary" style={{ marginTop: '1.5rem' }} onClick={handleLogout}>
                    <LogOut size={16} /> Logout & Switch Account
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {loading && statusMessage && (
        <div style={{ position: 'fixed', bottom: '2rem', right: '2rem', background: 'var(--card-bg)', border: '1px solid var(--glass-border)', padding: '1rem 2rem', borderRadius: '16px', display: 'flex', alignItems: 'center', gap: '1rem', zIndex: 1000, backdropFilter: 'blur(10px)', boxShadow: '0 10px 30px rgba(0,0,0,0.5)' }}>
          <Loader2 className="animate-spin" size={20} color="var(--accent-color)" />
          <span style={{ fontWeight: 500 }}>{statusMessage}</span>
        </div>
      )}
    </div>
  );
}

const style = document.createElement('style');
style.textContent = `
  .animate-spin { animation: spin 1s linear infinite; }
  @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
`;
document.head.appendChild(style);

export default App;
