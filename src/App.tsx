import { lazy, Suspense, useEffect, useState } from 'react';
import { Routes, Route, NavLink, Link, useLocation } from 'react-router-dom';
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/csr/ArrowUpRight';
import { ScalesIcon } from '@phosphor-icons/react/dist/csr/Scales';
import { SunIcon } from '@phosphor-icons/react/dist/csr/Sun';
import { MoonIcon } from '@phosphor-icons/react/dist/csr/Moon';
import { useAuth } from './auth';
import { useResource } from './api';
import { Loading } from './components';
import Leaderboards from './pages/Leaderboards';
const Arena = lazy(() => import('./pages/Arena'));
const Auth = lazy(() => import('./pages/Auth'));
const Profile = lazy(() => import('./pages/Profile'));
const Judgments = lazy(() => import('./pages/Judgments'));
const System = lazy(() => import('./pages/System'));
const Compare = lazy(() => import('./pages/Compare'));
const Admin = lazy(() => import('./pages/Admin'));

interface Stats { systems: number; demo_systems: number }

export default function App() {
  const { user, signOut } = useAuth(), location = useLocation();
  const [theme, setTheme] = useState(() => localStorage.getItem('parlibench.theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('parlibench.theme', theme); }, [theme]);
  useEffect(() => { window.scrollTo(0, 0); }, [location.pathname]);
  const stats = useResource<Stats>(location.pathname === '/admin' ? null : '/stats');
  const demo = location.pathname !== '/admin' && !!stats.data && stats.data.systems > 0 && stats.data.demo_systems === stats.data.systems;
  return <>
    <a className="skip-link" href="#main">Skip to content</a>
    <header className="site-header"><div className="wrap nav-wrap">
      <Link className="brand" to="/" aria-label="ParliBench home"><ScalesIcon size={22} weight="bold" />ParliBench</Link>
      <nav aria-label="Main navigation"><NavLink to={location.pathname === '/' ? '/' : '/leaderboard'}>Leaderboard</NavLink><NavLink to="/arena">Arena</NavLink>{!!user?.is_admin && <NavLink to="/admin">Admin</NavLink>}{user && <NavLink to={`/profile/${user.username}`}>My profile</NavLink>}</nav>
      <div className="nav-actions">
        <button className="icon-button" aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`} onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>{theme === 'light' ? <MoonIcon size={18} /> : <SunIcon size={18} />}</button>
        {user ? <><span className="nav-username">{user.username}</span><button className="text-button" onClick={() => void signOut()}>Sign out</button></> : <Link className="button small" to="/login">Sign in</Link>}
      </div>
    </div></header>
    {demo && <div className="demo-notice"><p className="wrap">Fictional demo models and votes.</p></div>}
    <main id="main"><Suspense fallback={<Loading />}><Routes>
      <Route path="/" element={<Leaderboards />} />
      <Route path="/arena" element={<Arena />} />
      <Route path="/leaderboard" element={<Leaderboards />} />
      <Route path="/login" element={<Auth mode="login" />} />
      <Route path="/register" element={<Auth mode="register" />} />
      <Route path="/profile/me/judgments" element={<Judgments />} />
      <Route path="/profile/:username" element={<Profile />} />
      <Route path="/systems/:id" element={<System />} />
      <Route path="/compare/:a/:b" element={<Compare />} />
      <Route path="/admin" element={<Admin />} />
      <Route path="*" element={<div className="empty-state"><h1>Page not found</h1><Link to="/">Back to ParliBench</Link></div>} />
    </Routes></Suspense></main>
    <footer className="site-footer"><div className="wrap footer-wrap"><Link className="footer-brand" to="/">ParliBench</Link><nav aria-label="Footer"><Link to="/leaderboard?method=1#method">Methodology</Link><a href="https://github.com/Danielw412/ParliBench" target="_blank" rel="noreferrer">GitHub <ArrowUpRightIcon /></a></nav></div></footer>
  </>;
}
