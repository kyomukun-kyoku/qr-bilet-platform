import React, { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Html5Qrcode } from 'html5-qrcode';

const API = '/api';

const COVERS = [
  { label: 'Терең графит (Cinema Dark)', value: 'linear-gradient(160deg, #1e293b 0%, #0f172a 100%)' },
  { label: 'Корольдік индиго (Stage Indigo)', value: 'linear-gradient(160deg, #312e81 0%, #1e1b4b 100%)' },
  { label: 'Изумруд зал (Emerald Hall)', value: 'linear-gradient(160deg, #065f46 0%, #064e3b 100%)' },
  { label: 'Бордо театр (Velvet Theatre)', value: 'linear-gradient(160deg, #7f1d1d 0%, #450a0a 100%)' },
];

const CATEGORY_PRESETS = ['Кино', 'Концерт', 'Опера', 'Театр', 'Стенд-ап', 'Спорт'];
const FILTER_TABS = ['Барлығы', 'Кино', 'Концерт', 'Опера', 'Театр', 'Стенд-ап', 'Спорт', 'Басқа'];

const DEFAULT_TIERS = [
  { name: 'Стандарт', price: '5000', totalSeats: '50' },
  { name: 'VIP', price: '15000', totalSeats: '15' },
];

const KAZ_WEEKDAYS = ['Жс', 'Дс', 'Сс', 'Ср', 'Бс', 'Жм', 'Сб'];
const KAZ_MONTHS = [
  'Қаңтар',
  'Ақпан',
  'Наурыз',
  'Сәуір',
  'Мамыр',
  'Маусым',
  'Шілде',
  'Тамыз',
  'Қыркүйек',
  'Қазан',
  'Қараша',
  'Желтоқсан',
];

function normalizeCategory(raw) {
  const val = (raw || '').trim().toLowerCase();
  if (!val) return 'Басқа';
  if (val.includes('кино') || val.includes('фильм') || val === 'cinema' || val === 'movie') return 'Кино';
  if (val.includes('опера') || val.includes('opera') || val.includes('балет') || val.includes('филармония')) return 'Опера';
  if (val.includes('концерт') || val === 'concert') return 'Концерт';
  if (val.includes('театр') || val === 'theatre' || val === 'theater') return 'Театр';
  if (val.includes('стенд') || val.includes('stand') || val.includes('юмор') || val.includes('әзіл')) return 'Стенд-ап';
  if (val.includes('спорт') || val.includes('матч') || val === 'sport') return 'Спорт';
  return 'Басқа';
}

function parseEventCategory(ev) {
  const desc = ev.description || '';
  const match = desc.match(/^\[([^\]]+)\]\s*(.*)$/s);
  if (match) {
    return {
      category: normalizeCategory(match[1].trim()),
      cleanDescription: match[2],
    };
  }
  const combined = `${ev.title || ''} ${desc}`.toLowerCase();
  let detected = 'Басқа';
  if (combined.includes('stand-up') || combined.includes('стенд') || combined.includes('әзіл')) {
    detected = 'Стенд-ап';
  } else if (combined.includes('опера') || combined.includes('opera') || combined.includes('балет')) {
    detected = 'Опера';
  } else if (combined.includes('music') || combined.includes('fest') || combined.includes('концерт') || combined.includes('музыка')) {
    detected = 'Концерт';
  } else if (combined.includes('кино') || combined.includes('фильм')) {
    detected = 'Кино';
  } else if (combined.includes('театр')) {
    detected = 'Театр';
  } else if (combined.includes('спорт')) {
    detected = 'Спорт';
  }
  return { category: detected, cleanDescription: desc };
}

function parseCoverMedia(coverUrl) {
  if (!coverUrl) {
    return { poster: COVERS[0].value, banner: COVERS[0].value };
  }
  if (coverUrl.startsWith('{')) {
    try {
      const parsed = JSON.parse(coverUrl);
      const fallback = parsed.poster || parsed.banner || COVERS[0].value;
      return {
        poster: parsed.poster || fallback,
        banner: parsed.banner || fallback,
      };
    } catch {
      return { poster: COVERS[0].value, banner: COVERS[0].value };
    }
  }
  return { poster: coverUrl, banner: coverUrl };
}

function toDateKey(dateInput) {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toDateTimeLocalValue(dateInput) {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '2026-12-25T19:00';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatCardNumber(val) {
  const digits = val.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function getCardNetwork(digits) {
  if (digits.startsWith('4')) return 'VISA';
  if (/^5[1-5]/.test(digits) || /^2[2-7]/.test(digits)) return 'Mastercard';
  if (digits.startsWith('9400')) return 'Kaspi Gold';
  return 'BANK CARD';
}

export default function App() {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('qazaqbilet_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [authMode, setAuthMode] = useState('LOGIN');
  const [authForm, setAuthForm] = useState({ fullName: '', email: '', password: '' });
  const [authError, setAuthError] = useState('');

  // Жеке профиль баптаулары (ник, логин, құпиясөзді 2 рет растап ауыстыру)
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileForm, setProfileForm] = useState({
    fullName: '',
    email: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [profileError, setProfileError] = useState('');

  // Бас әкімші (ADMIN) күйлері
  const [allUsers, setAllUsers] = useState([]);
  const [adminRoleTab, setAdminRoleTab] = useState('VIEWER'); // VIEWER | ORGANIZER | CONTROLLER
  const [newStaffForm, setNewStaffForm] = useState({ fullName: '', email: '', password: '' });
  const [editingStaff, setEditingStaff] = useState(null); // { id, fullName, email, password, role }

  // Көрермен бөлімдері: EVENTS | TICKETS | CABINET
  const [viewerTab, setViewerTab] = useState('EVENTS');
  const [selectedCategory, setSelectedCategory] = useState('Барлығы');
  const [selectedDateKey, setSelectedDateKey] = useState('ALL');
  const [heroIndex, setHeroIndex] = useState(0);
  const [selectedEventId, setSelectedEventId] = useState(null);

  const [cardNumber, setCardNumber] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [topUpAmount, setTopUpAmount] = useState('15000');
  const [walletHistory, setWalletHistory] = useState([]);

  const [events, setEvents] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [myTickets, setMyTickets] = useState([]);
  const [logs, setLogs] = useState([]);
  const [notice, setNotice] = useState(null);
  const [expandedEventId, setExpandedEventId] = useState(null);

  // Ұйымдастырушы формасы (жасау және бар афишаны өңдеу)
  const [editingEventId, setEditingEventId] = useState(null);
  const [title, setTitle] = useState('');
  const [categoryInput, setCategoryInput] = useState('Опера');
  const [description, setDescription] = useState('');
  const [venue, setVenue] = useState('');
  const [fallbackGradient, setFallbackGradient] = useState(COVERS[0].value);
  const [posterImage, setPosterImage] = useState(null); // 2:3 тік постер
  const [bannerImage, setBannerImage] = useState(null); // 16:9 жоғарғы баннер
  const [rawPosterSrc, setRawPosterSrc] = useState(null);
  const [rawBannerSrc, setRawBannerSrc] = useState(null);
  const [eventDate, setEventDate] = useState('2026-12-25T19:00');
  const [tiers, setTiers] = useState(DEFAULT_TIERS);

  // Суретті қию және масштабтау терезесі
  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [cropTarget, setCropTarget] = useState('POSTER'); // POSTER (2:3) | BANNER (16:9)
  const [activeCropSrc, setActiveCropSrc] = useState(null);
  const [imgNaturalSize, setImgNaturalSize] = useState({ w: 800, h: 1200 });
  const [cropZoom, setCropZoom] = useState(1);
  const [cropOffset, setCropOffset] = useState({ x: 0, y: 0 });
  const [isDraggingCrop, setIsDraggingCrop] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const cropImgRef = useRef(null);
  const posterInputRef = useRef(null);
  const bannerInputRef = useRef(null);

  // Бақылаушы (QR-сканер)
  const [scannedUrlToken, setScannedUrlToken] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('scan') || '';
  });
  const [manualCode, setManualCode] = useState(scannedUrlToken);
  const [scanResult, setScanResult] = useState(null);
  const [cameraActive, setCameraActive] = useState(false);
  const scannerRef = useRef(null);
  const fileInputRef = useRef(null);

  const saveSession = (u, resetUi = true) => {
    setUser(u);
    if (resetUi) {
      setNotice(null);
      setScanResult(null);
      setExpandedEventId(null);
      setSelectedEventId(null);
      setEditingEventId(null);
      setEditingStaff(null);
    }
    if (u) {
      localStorage.setItem('qazaqbilet_user', JSON.stringify(u));
    } else {
      localStorage.removeItem('qazaqbilet_user');
      setMyTickets([]);
      setAllUsers([]);
      setWalletHistory([]);
      setViewerTab('EVENTS');
    }
  };

  const clearUrlScanParam = () => {
    setScannedUrlToken('');
    window.history.replaceState({}, '', window.location.pathname);
  };

  const loadAll = async (activeUser = user) => {
    try {
      const [eRes, lRes] = await Promise.all([
        fetch(`${API}/events`).then((r) => r.json()),
        fetch(`${API}/checkin/logs`).then((r) => r.json()),
      ]);
      setEvents(Array.isArray(eRes) ? eRes : []);
      setLogs(Array.isArray(lRes) ? lRes : []);

      if (activeUser) {
        const freshUser = await fetch(`${API}/users/${activeUser.id}`).then((r) => r.json());
        if (freshUser && freshUser.id && freshUser.balance !== activeUser.balance) {
          saveSession(freshUser, false);
        }
        if (activeUser.role === 'VIEWER') {
          const tRes = await fetch(`${API}/tickets/my/${activeUser.id}`).then((r) => r.json());
          setMyTickets(Array.isArray(tRes) ? tRes : []);
        }
        if (activeUser.role === 'ADMIN') {
          const uRes = await fetch(`${API}/admin/users`).then((r) => r.json());
          setAllUsers(Array.isArray(uRes) ? uRes : []);
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    loadAll(user);
  }, [user?.id]);

  useEffect(() => {
    if (scannedUrlToken && user?.role === 'CONTROLLER' && !scanResult) {
      verifyQrToken(scannedUrlToken, user.id);
    }
  }, [scannedUrlToken, user?.id]);

  useEffect(() => {
    return () => {
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {});
      }
    };
  }, [user?.id]);

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    const url = authMode === 'LOGIN' ? `${API}/auth/login` : `${API}/auth/register`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(authForm),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthError(data.message || 'Қате орын алды');
      return;
    }
    saveSession(data);
  };

  // Профильді ашу және сақтау (ник, логин, құпиясөзді 2 рет енгізіп ауыстыру)
  const openProfileModal = () => {
    if (!user) return;
    setProfileForm({
      fullName: user.fullName || '',
      email: user.email || '',
      newPassword: '',
      confirmPassword: '',
    });
    setProfileError('');
    setProfileModalOpen(true);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!user) return;
    setProfileError('');

    if (profileForm.newPassword || profileForm.confirmPassword) {
      if (profileForm.newPassword !== profileForm.confirmPassword) {
        setProfileError('Жаңа құпиясөздер сәйкес келмейді! Екі өріске бірдей құпиясөз жазыңыз.');
        return;
      }
      if (profileForm.newPassword.trim().length < 4) {
        setProfileError('Құпиясөз кемінде 4 таңбадан тұруы керек.');
        return;
      }
    }

    const res = await fetch(`${API}/users/${user.id}/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: profileForm.fullName,
        email: profileForm.email,
        newPassword: profileForm.newPassword || undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setProfileError(data.message || 'Профильді сақтау кезінде қате шықты');
      return;
    }

    saveSession(data, false);
    setProfileModalOpen(false);
    setNotice({ ok: true, text: 'Жеке профиль деректері сәтті жаңартылды!' });
    loadAll(data);
  };

  // Бас әкімші: жаңа Ұйымдастырушы немесе Бақылаушы қосу
  const handleCreateStaff = async (e) => {
    e.preventDefault();
    const res = await fetch(`${API}/admin/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: newStaffForm.fullName,
        email: newStaffForm.email,
        password: newStaffForm.password,
        role: adminRoleTab,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setNotice({ ok: false, text: data.message || 'Қызметкер қосу кезінде қате шықты' });
      return;
    }
    setNewStaffForm({ fullName: '', email: '', password: '' });
    setNotice({
      ok: true,
      text: `Жаңа ${adminRoleTab === 'ORGANIZER' ? 'ұйымдастырушы' : 'бақылаушы'} (${data.email}) сәтті қосылды!`,
    });
    loadAll(user);
  };

  const handleUpdateStaff = async (e) => {
    e.preventDefault();
    if (!editingStaff) return;
    const res = await fetch(`${API}/admin/users/${editingStaff.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: editingStaff.fullName,
        email: editingStaff.email,
        password: editingStaff.password || undefined,
        role: editingStaff.role,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setNotice({ ok: false, text: data.message || 'Жаңарту кезінде қате шықты' });
      return;
    }
    setEditingStaff(null);
    setNotice({ ok: true, text: `Қызметкер (${data.email}) деректері жаңартылды!` });
    loadAll(user);
  };

  const handleDeleteUserByAdmin = async (targetUser) => {
    const res = await fetch(`${API}/admin/users/${targetUser.id}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) {
      setNotice({ ok: false, text: data.message || 'Өшіру мүмкін болмады' });
      return;
    }
    setNotice({ ok: true, text: `Пайдаланушы (${targetUser.email}) өшірілді.` });
    loadAll(user);
  };

  const handleTopUp = async (e) => {
    e.preventDefault();
    if (!user) return;
    const res = await fetch(`${API}/users/${user.id}/topup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cardNumber,
        cvv: cardCvv,
        amount: Number(topUpAmount),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setNotice({ ok: false, text: data.message || 'Карта деректері қате' });
      return;
    }
    const cleanDigits = cardNumber.replace(/\s+/g, '');
    setWalletHistory((prev) => [
      {
        id: Date.now(),
        type: 'IN',
        title: `Картадан толтыру (•••• ${cleanDigits.slice(-4)})`,
        amount: Number(topUpAmount),
        time: new Date().toLocaleTimeString('kk-KZ'),
      },
      ...prev,
    ]);
    saveSession(data, false);
    setCardCvv('');
    setNotice({
      ok: true,
      text: `Шотыңыз ${Number(topUpAmount).toLocaleString('ru-RU')} ₸ сомасына сәтті толтырылды!`,
    });
  };

  const handleBuyTicket = async (eventId, tierId, tierPrice, eventTitle) => {
    if (!user) return;
    if ((user.balance ?? 0) < tierPrice) {
      setSelectedEventId(null);
      setViewerTab('CABINET');
      setNotice({
        ok: false,
        text: `Шотта қаражат жеткіліксіз (${(user.balance ?? 0).toLocaleString('ru-RU')} ₸). Алдымен жеке шотыңызды толтырыңыз!`,
      });
      return;
    }

    const res = await fetch(`${API}/tickets/buy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId, tierId, viewerId: user.id }),
    });
    const data = await res.json();
    if (!res.ok) {
      setNotice({ ok: false, text: data.message || 'Қате орын алды' });
      return;
    }
    if (data.user) {
      saveSession(data.user, false);
    }
    setWalletHistory((prev) => [
      {
        id: Date.now(),
        type: 'OUT',
        title: `Билет сатып алу: ${eventTitle}`,
        amount: tierPrice,
        time: new Date().toLocaleTimeString('kk-KZ'),
      },
      ...prev,
    ]);
    setSelectedEventId(null);
    setNotice({
      ok: true,
      text: `Билет сәтті сатып алынды! QR-билет «Менің билеттерім» бөліміне сақталды.`,
      actionLabel: 'Менің билеттерімді ашу →',
      onAction: () => {
        setViewerTab('TICKETS');
        setNotice(null);
      },
    });
    loadAll(data.user || user);
  };

  const getCropBoxDimensions = (target = cropTarget) => {
    return target === 'POSTER' ? { w: 260, h: 390 } : { w: 480, h: 270 };
  };

  const applyContainFit = (natW, natH, target) => {
    const box = getCropBoxDimensions(target);
    const coverScale = Math.max(box.w / natW, box.h / natH);
    const containScale = Math.min(box.w / natW, box.h / natH);
    const fitZoom = Number((containScale / coverScale).toFixed(3));
    setCropZoom(fitZoom);
    setCropOffset({ x: 0, y: 0 });
  };

  const openCropEditor = (dataUrl, target) => {
    const probe = new Image();
    probe.onload = () => {
      const natW = probe.naturalWidth || 800;
      const natH = probe.naturalHeight || 1200;
      setImgNaturalSize({ w: natW, h: natH });
      setCropTarget(target);
      setActiveCropSrc(dataUrl);
      applyContainFit(natW, natH, target);
      setCropModalOpen(true);
    };
    probe.src = dataUrl;
  };

  const handleMediaFileSelect = (e, target) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      if (target === 'POSTER') {
        setRawPosterSrc(dataUrl);
      } else {
        setRawBannerSrc(dataUrl);
      }
      openCropEditor(dataUrl, target);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleCropPointerDown = (e) => {
    e.preventDefault();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    setIsDraggingCrop(true);
    dragStartRef.current = { x: clientX - cropOffset.x, y: clientY - cropOffset.y };
  };

  const handleCropPointerMove = (e) => {
    if (!isDraggingCrop) return;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    setCropOffset({
      x: clientX - dragStartRef.current.x,
      y: clientY - dragStartRef.current.y,
    });
  };

  const handleCropPointerUp = () => {
    setIsDraggingCrop(false);
  };

  const applyCroppedImage = () => {
    const img = cropImgRef.current;
    if (!img) return;

    const box = getCropBoxDimensions(cropTarget);
    const outW = cropTarget === 'POSTER' ? 420 : 800;
    const outH = cropTarget === 'POSTER' ? 630 : 450;
    const ratioX = outW / box.w;
    const ratioY = outH / box.h;

    const natW = imgNaturalSize.w;
    const natH = imgNaturalSize.h;
    const baseCoverScale = Math.max(box.w / natW, box.h / natH);
    const dispW = natW * baseCoverScale * cropZoom;
    const dispH = natH * baseCoverScale * cropZoom;

    const drawX = ((box.w - dispW) / 2 + cropOffset.x) * ratioX;
    const drawY = ((box.h - dispH) / 2 + cropOffset.y) * ratioY;
    const drawW = dispW * ratioX;
    const drawH = dispH * ratioY;

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, outW, outH);
    const bgScale = Math.max(outW / natW, outH / natH);
    const bgW = natW * bgScale;
    const bgH = natH * bgScale;
    ctx.save();
    ctx.filter = 'blur(16px) brightness(0.45)';
    ctx.drawImage(img, (outW - bgW) / 2, (outH - bgH) / 2, bgW, bgH);
    ctx.restore();

    ctx.drawImage(img, drawX, drawY, drawW, drawH);

    let quality = 0.76;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    while (dataUrl.length > 42000 && quality > 0.28) {
      quality -= 0.08;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    if (cropTarget === 'POSTER') {
      setPosterImage(dataUrl);
    } else {
      setBannerImage(dataUrl);
    }
    setCropModalOpen(false);
  };

  const resetEventForm = () => {
    setEditingEventId(null);
    setTitle('');
    setCategoryInput('Опера');
    setDescription('');
    setVenue('');
    setPosterImage(null);
    setBannerImage(null);
    setRawPosterSrc(null);
    setRawBannerSrc(null);
    setFallbackGradient(COVERS[0].value);
    setEventDate('2026-12-25T19:00');
    setTiers(DEFAULT_TIERS);
  };

  const startEditEvent = (ev) => {
    setEditingEventId(ev.id);
    setTitle(ev.title);
    setCategoryInput(ev._category);
    setDescription(ev._cleanDescription);
    setVenue(ev.venue);
    setEventDate(toDateTimeLocalValue(ev.eventDate));

    const media = parseCoverMedia(ev.coverUrl);
    const isPosterImg = media.poster.startsWith('data:image') || media.poster.startsWith('http');
    const isBannerImg = media.banner.startsWith('data:image') || media.banner.startsWith('http');

    setPosterImage(isPosterImg ? media.poster : null);
    setRawPosterSrc(isPosterImg ? media.poster : null);
    setBannerImage(isBannerImg ? media.banner : null);
    setRawBannerSrc(isBannerImg ? media.banner : null);
    if (!isPosterImg) {
      setFallbackGradient(media.poster);
    }

    if (ev.tiers && ev.tiers.length > 0) {
      setTiers(
        ev.tiers.map((t) => ({
          id: t.id,
          name: t.name,
          price: String(t.price),
          totalSeats: String(t.totalSeats),
        })),
      );
    } else {
      setTiers(DEFAULT_TIERS);
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveEvent = async (e) => {
    e.preventDefault();
    if (!user) return;
    const resolvedCategory = normalizeCategory(categoryInput);
    const formattedTiers = tiers.map((t) => ({
      ...(t.id ? { id: t.id } : {}),
      name: t.name,
      price: Number(t.price) || 0,
      totalSeats: Math.max(1, Number(t.totalSeats) || 1),
    }));

    let finalCoverPayload = fallbackGradient;
    if (posterImage || bannerImage) {
      finalCoverPayload = JSON.stringify({
        poster: posterImage || bannerImage || fallbackGradient,
        banner: bannerImage || posterImage || fallbackGradient,
      });
    }

    const isEditing = Boolean(editingEventId);
    const url = isEditing ? `${API}/events/${editingEventId}` : `${API}/events`;
    const method = isEditing ? 'PATCH' : 'POST';

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        description: `[${resolvedCategory}] ${description.trim()}`,
        venue,
        coverUrl: finalCoverPayload,
        eventDate,
        organizerId: user.id,
        tiers: formattedTiers,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      resetEventForm();
      setNotice({
        ok: true,
        text: isEditing
          ? `Іс-шара деректері мен бағалары сәтті жаңартылды!`
          : `Жаңа іс-шара «${resolvedCategory}» бөліміне сәтті жарияланды!`,
      });
      loadAll(user);
    } else {
      setNotice({
        ok: false,
        text: data.message || 'Іс-шараны сақтау кезінде қате шықты.',
      });
    }
  };

  const handleDeleteEvent = async (eventId) => {
    await fetch(`${API}/events/${eventId}`, { method: 'DELETE' });
    if (editingEventId === eventId) {
      resetEventForm();
    }
    setNotice({ ok: true, text: 'Іс-шара өшірілді.' });
    loadAll(user);
  };

  const verifyQrToken = async (token, customCtrlId) => {
    if (!token) return;
    const controllerId = customCtrlId || (user?.role === 'CONTROLLER' ? user.id : undefined);
    const res = await fetch(`${API}/checkin/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qrToken: token, controllerId }),
    });
    const data = await res.json();
    setScanResult(data);
    loadAll(user);
  };

  const startCamera = async () => {
    setCameraActive(true);
    setTimeout(async () => {
      try {
        const html5Qr = new Html5Qrcode('qr-reader');
        scannerRef.current = html5Qr;
        await html5Qr.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 240, height: 240 } },
          async (decodedText) => {
            await html5Qr.stop();
            setCameraActive(false);
            setManualCode(decodedText);
            verifyQrToken(decodedText);
          },
        );
      } catch {
        setCameraActive(false);
        setNotice({
          ok: false,
          text: 'HTTP адресте тікелей видео-камера бұғатталған. «📸 Фото / Камера арқылы QR сканерлеу» батырмасын басыңыз.',
        });
      }
    }, 100);
  };

  const stopCamera = async () => {
    if (scannerRef.current) {
      await scannerRef.current.stop().catch(() => {});
    }
    setCameraActive(false);
  };

  const handleQrImageScan = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const html5Qr = new Html5Qrcode('qr-file-scanner');
      const decodedText = await html5Qr.scanFile(file, false);
      setManualCode(decodedText);
      verifyQrToken(decodedText);
    } catch {
      setNotice({
        ok: false,
        text: 'Суреттен QR-код анықталмады. QR-кодты жақынырақ және анық етіп түсіріңіз.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const pageBgStyle = {
    minHeight: '100vh',
    background: '#ffffff',
    color: '#111827',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif',
  };

  const cardStyle = {
    background: '#ffffff',
    border: '1px solid #e5e7eb',
    borderRadius: '16px',
    padding: '20px',
    marginBottom: '18px',
    boxShadow: '0 2px 10px rgba(17, 24, 39, 0.04)',
  };

  const btnStyle = (active, bg = '#5b4fe9') => ({
    background: active ? bg : '#f3f4f6',
    color: active ? '#ffffff' : '#1f2937',
    border: active ? `1px solid ${bg}` : '1px solid #e5e7eb',
    padding: '10px 16px',
    borderRadius: '12px',
    cursor: 'pointer',
    fontWeight: 600,
    fontSize: '14px',
    transition: '0.15s ease',
  });

  const inputStyle = {
    width: '100%',
    boxSizing: 'border-box',
    padding: '11px 14px',
    borderRadius: '12px',
    border: '1px solid #d1d5db',
    background: '#f9fafb',
    color: '#111827',
    marginBottom: '12px',
    fontSize: '14px',
    outline: 'none',
  };

  const roleLabels = {
    VIEWER: 'Көрермен',
    ORGANIZER: 'Ұйымдастырушы',
    CONTROLLER: 'Бақылаушы',
    ADMIN: 'Бас әкімші',
  };

  const getMediaBackground = (mediaValue, darkOverlay = true) => {
    if (!mediaValue) return { background: COVERS[0].value };
    if (mediaValue.startsWith('data:image') || mediaValue.startsWith('http')) {
      return {
        backgroundImage: darkOverlay
          ? `linear-gradient(to top, rgba(15,23,42,0.88) 0%, rgba(15,23,42,0.22) 55%, rgba(15,23,42,0.08) 100%), url(${mediaValue})`
          : `url(${mediaValue})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      };
    }
    return { background: mediaValue };
  };

  const BrandLogo = () => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
      <div
        style={{
          width: '34px',
          height: '34px',
          borderRadius: '10px',
          background: 'linear-gradient(135deg, #5b4fe9 0%, #18c139 100%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#ffffff',
          fontWeight: 900,
          fontSize: '15px',
          boxShadow: '0 4px 10px rgba(91, 79, 233, 0.25)',
        }}
      >
        QB
      </div>
      <div style={{ lineHeight: 1.1 }}>
        <span style={{ fontSize: '20px', fontWeight: 800, letterSpacing: '-0.5px', color: '#111827' }}>
          Qazaq<span style={{ color: '#5b4fe9' }}>Bilet</span>
        </span>
        <div style={{ fontSize: '10px', fontWeight: 600, color: '#6b7280', letterSpacing: '0.4px' }}>
          QR TICKETS
        </div>
      </div>
    </div>
  );

  const renderUrlScanCard = () => {
    if (!scannedUrlToken) return null;
    return (
      <div style={{ ...cardStyle, border: '2px solid #5b4fe9', background: '#f5f3ff' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ marginTop: 0, marginBottom: '6px' }}>📱 Кіреберістегі QR-код анықталды!</h3>
          <button
            onClick={clearUrlScanParam}
            style={{ background: 'transparent', border: 'none', color: '#6b7280', cursor: 'pointer', fontSize: '16px' }}
          >
            ✕
          </button>
        </div>
        <p style={{ fontSize: '12px', color: '#4b5563', wordBreak: 'break-all', marginTop: 0 }}>
          Билет коды: <b>{scannedUrlToken}</b>
        </p>
        <button
          style={{ ...btnStyle(true, '#18c139'), width: '100%' }}
          onClick={() => verifyQrToken(scannedUrlToken)}
        >
          ✅ Бақылаушы ретінде тексеру және өшіру
        </button>
        {scanResult && (
          <div
            style={{
              marginTop: '14px',
              padding: '14px',
              borderRadius: '12px',
              background: scanResult.isValid ? '#ecfdf5' : '#fef2f2',
              border: `1px solid ${scanResult.isValid ? '#10b981' : '#ef4444'}`,
              color: scanResult.isValid ? '#065f46' : '#991b1b',
            }}
          >
            <div style={{ fontWeight: 800, fontSize: '16px' }}>
              {scanResult.isValid ? '✅ ӨТУГЕ РҰҚСАТ' : '⛔ КІРУГЕ ТЫЙЫМ САЛЫНДЫ'}
            </div>
            <div style={{ fontSize: '13px', marginTop: '4px' }}>{scanResult.message}</div>
          </div>
        )}
      </div>
    );
  };

  // КІРУ ЖӘНЕ ТІРКЕЛУ ЭКРАНЫ
  if (!user) {
    return (
      <div style={{ ...pageBgStyle, background: '#f5f6f8' }}>
        <div style={{ maxWidth: '440px', margin: '0 auto', padding: '64px 20px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '24px' }}>
            <BrandLogo />
            <p style={{ color: '#6b7280', fontSize: '14px', marginTop: '8px', textAlign: 'center' }}>
              Кино, концерттер, опера және іс-шараларға электронды QR-билеттер
            </p>
          </div>

          {renderUrlScanCard()}

          <div style={cardStyle}>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '18px' }}>
              <button
                style={{ ...btnStyle(authMode === 'LOGIN', '#5b4fe9'), flex: 1 }}
                onClick={() => {
                  setAuthMode('LOGIN');
                  setAuthError('');
                }}
              >
                Кіру
              </button>
              <button
                style={{ ...btnStyle(authMode === 'REGISTER', '#5b4fe9'), flex: 1 }}
                onClick={() => {
                  setAuthMode('REGISTER');
                  setAuthError('');
                }}
              >
                Тіркелу
              </button>
            </div>

            {authError && (
              <div
                style={{
                  background: '#fef2f2',
                  border: '1px solid #ef4444',
                  color: '#991b1b',
                  padding: '10px',
                  borderRadius: '10px',
                  marginBottom: '12px',
                  fontSize: '13px',
                }}
              >
                {authError}
              </div>
            )}

            <form onSubmit={handleAuthSubmit}>
              {authMode === 'REGISTER' && (
                <>
                  <label style={{ fontSize: '13px', color: '#4b5563', fontWeight: 500 }}>Аты-жөніңіз (Никнейм)</label>
                  <input
                    required
                    style={inputStyle}
                    placeholder="Мысалы: Серік Нұрасыл"
                    value={authForm.fullName}
                    onChange={(e) => setAuthForm({ ...authForm, fullName: e.target.value })}
                  />
                </>
              )}

              <label style={{ fontSize: '13px', color: '#4b5563', fontWeight: 500 }}>Логин</label>
              <input
                required
                type="text"
                style={inputStyle}
                placeholder="Логиніңізді енгізіңіз"
                value={authForm.email}
                onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
              />

              <label style={{ fontSize: '13px', color: '#4b5563', fontWeight: 500 }}>Құпиясөз</label>
              <input
                required
                type="password"
                style={inputStyle}
                placeholder="••••••••"
                value={authForm.password}
                onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
              />

              <button type="submit" style={{ ...btnStyle(true, '#18c139'), width: '100%', marginTop: '4px' }}>
                {authMode === 'LOGIN' ? 'Жүйеге кіру' : 'Тіркелу (Көрермен)'}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  const enrichedEvents = events.map((ev) => {
    const parsed = parseEventCategory(ev);
    const media = parseCoverMedia(ev.coverUrl);
    const minPrice = ev.tiers?.length ? Math.min(...ev.tiers.map((t) => t.price)) : 0;
    return {
      ...ev,
      _category: parsed.category,
      _cleanDescription: parsed.cleanDescription,
      _poster: media.poster,
      _banner: media.banner,
      _dateKey: toDateKey(ev.eventDate),
      _minPrice: minPrice,
    };
  });

  // Күндер лентасы
  const dateChipsMap = new Map();
  enrichedEvents.forEach((ev) => {
    if (ev._dateKey) {
      dateChipsMap.set(ev._dateKey, new Date(ev.eventDate));
    }
  });
  const baseDate = new Date();
  for (let i = 0; i < 10; i += 1) {
    const d = new Date(baseDate);
    d.setDate(baseDate.getDate() + i);
    const key = toDateKey(d);
    if (!dateChipsMap.has(key)) dateChipsMap.set(key, d);
  }
  const sortedDateChips = Array.from(dateChipsMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(0, 14);

  const filteredEvents = enrichedEvents.filter((ev) => {
    const matchesCategory = selectedCategory === 'Барлығы' || ev._category === selectedCategory;
    const matchesDate = selectedDateKey === 'ALL' || ev._dateKey === selectedDateKey;
    const matchesQuery =
      ev.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      ev.venue.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesDate && matchesQuery;
  });

  const featuredEvents = enrichedEvents.length > 0 ? enrichedEvents : [];
  const activeHero = featuredEvents.length > 0 ? featuredEvents[heroIndex % featuredEvents.length] : null;
  const selectedEvent = enrichedEvents.find((ev) => ev.id === selectedEventId) || null;

  const myEvents = enrichedEvents.filter((ev) => ev.organizerId === user.id);
  const totalSold = myEvents.reduce((sum, ev) => sum + (ev.tickets?.length || 0), 0);
  const totalUsed = myEvents.reduce(
    (sum, ev) => sum + (ev.tickets || []).filter((t) => t.status === 'USED').length,
    0,
  );
  const totalRevenue = myEvents.reduce(
    (sum, ev) => sum + (ev.tickets || []).reduce((s, t) => s + (t.tier?.price || 0), 0),
    0,
  );

  // Админ статистикасы
  const viewersList = allUsers.filter((u) => u.role === 'VIEWER');
  const organizersList = allUsers.filter((u) => u.role === 'ORGANIZER');
  const controllersList = allUsers.filter((u) => u.role === 'CONTROLLER');
  const activeAdminUsersList =
    adminRoleTab === 'VIEWER'
      ? viewersList
      : adminRoleTab === 'ORGANIZER'
        ? organizersList
        : controllersList;

  const rawCardDigits = cardNumber.replace(/\s+/g, '');
  const detectedFormCategory = normalizeCategory(categoryInput);

  return (
    <div style={pageBgStyle}>
      {/* ЖЕКЕ ПРОФИЛЬ БАПТАУЛАРЫ МОДАЛЬДЫ ТЕРЕЗЕСІ (НИК, ЛОГИН, ҚҰПИЯСӨЗ 2 РЕТ) */}
      {profileModalOpen && (
        <div
          onClick={() => setProfileModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(17,24,39,0.68)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#ffffff',
              borderRadius: '20px',
              padding: '24px',
              width: '100%',
              maxWidth: '460px',
              boxShadow: '0 24px 48px rgba(0,0,0,0.22)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ margin: 0, fontSize: '19px' }}>⚙️ Жеке профиль баптаулары</h3>
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                style={{ background: 'transparent', border: 'none', color: '#6b7280', cursor: 'pointer', fontSize: '18px' }}
              >
                ✕
              </button>
            </div>

            <p style={{ margin: '0 0 14px', fontSize: '13px', color: '#6b7280' }}>
              Никнеймді, логинді және құпиясөзді өзгерте аласыз. Барлық өзгерістер дерекқорда сақталады.
            </p>

            {profileError && (
              <div
                style={{
                  background: '#fef2f2',
                  border: '1px solid #ef4444',
                  color: '#991b1b',
                  padding: '10px',
                  borderRadius: '10px',
                  marginBottom: '12px',
                  fontSize: '13px',
                }}
              >
                {profileError}
              </div>
            )}

            <form onSubmit={handleSaveProfile}>
              <label style={{ fontSize: '13px', color: '#4b5563', fontWeight: 500 }}>Аты-жөні / Никнейм</label>
              <input
                required
                style={inputStyle}
                value={profileForm.fullName}
                onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
              />

              <label style={{ fontSize: '13px', color: '#4b5563', fontWeight: 500 }}>Логин</label>
              <input
                required
                style={inputStyle}
                value={profileForm.email}
                onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
              />

              <div style={{ borderTop: '1px solid #e5e7eb', margin: '12px 0', paddingTop: '12px' }}>
                <div style={{ fontSize: '12px', color: '#6b7280', marginBottom: '8px' }}>
                  Құпиясөзді ауыстырғыңыз келсе, жаңа құпиясөзді екі рет енгізіңіз (өзгертпесеңіз бос қалдырыңыз):
                </div>

                <label style={{ fontSize: '13px', color: '#4b5563', fontWeight: 500 }}>Жаңа құпиясөз</label>
                <input
                  type="password"
                  style={inputStyle}
                  placeholder="Жаңа құпиясөз"
                  value={profileForm.newPassword}
                  onChange={(e) => setProfileForm({ ...profileForm, newPassword: e.target.value })}
                />

                <label style={{ fontSize: '13px', color: '#4b5563', fontWeight: 500 }}>Жаңа құпиясөзді растау (қайталаңыз)</label>
                <input
                  type="password"
                  style={inputStyle}
                  placeholder="Жаңа құпиясөзді қайта жазыңыз"
                  value={profileForm.confirmPassword}
                  onChange={(e) => setProfileForm({ ...profileForm, confirmPassword: e.target.value })}
                />
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '6px' }}>
                <button type="button" style={btnStyle(false)} onClick={() => setProfileModalOpen(false)}>
                  Бас тарту
                </button>
                <button type="submit" style={btnStyle(true, '#18c139')}>
                  ✅ Сақтау
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* СУРЕТТІ ҚИЮ ЖӘНЕ ӨЛШЕМІН БАПТАУ МОДАЛЬДЫ ТЕРЕЗЕСІ */}
      {cropModalOpen && activeCropSrc && (() => {
        const box = getCropBoxDimensions(cropTarget);
        const baseCoverScale = Math.max(box.w / imgNaturalSize.w, box.h / imgNaturalSize.h);
        const dispW = imgNaturalSize.w * baseCoverScale * cropZoom;
        const dispH = imgNaturalSize.h * baseCoverScale * cropZoom;

        return (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(17,24,39,0.72)',
              zIndex: 9999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
            }}
          >
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e5e7eb',
                borderRadius: '20px',
                padding: '22px',
                width: '100%',
                maxWidth: '560px',
                maxHeight: '94vh',
                overflowY: 'auto',
                boxShadow: '0 20px 40px rgba(0,0,0,0.2)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <h3 style={{ margin: 0, fontSize: '18px' }}>
                  {cropTarget === 'POSTER'
                    ? '🎬 Карточка афишасын қию (Тік постер 2:3)'
                    : '🖥 Жоғарғы кең баннерді қию (16:9)'}
                </h3>
                <button
                  type="button"
                  onClick={() => setCropModalOpen(false)}
                  style={{ background: 'transparent', border: 'none', color: '#6b7280', cursor: 'pointer', fontSize: '18px' }}
                >
                  ✕
                </button>
              </div>

              <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#6b7280' }}>
                {cropTarget === 'POSTER'
                  ? 'Бұл сурет төмендегі афиша карточкаларында (2:3) көрінеді. Тінтуірмен жылжытыңыз немесе масштабты реттеңіз.'
                  : 'Бұл сурет сайттың жоғарғы басты слайдерінде (16:9) көрінеді. Тінтуірмен жылжытыңыз немесе масштабты реттеңіз.'}
              </p>

              <div
                onMouseDown={handleCropPointerDown}
                onMouseMove={handleCropPointerMove}
                onMouseUp={handleCropPointerUp}
                onMouseLeave={handleCropPointerUp}
                onTouchStart={handleCropPointerDown}
                onTouchMove={handleCropPointerMove}
                onTouchEnd={handleCropPointerUp}
                style={{
                  width: `${box.w}px`,
                  height: `${box.h}px`,
                  maxWidth: '100%',
                  margin: '0 auto',
                  borderRadius: '14px',
                  overflow: 'hidden',
                  position: 'relative',
                  background: '#0f172a',
                  border: '2px dashed #5b4fe9',
                  cursor: isDraggingCrop ? 'grabbing' : 'grab',
                  userSelect: 'none',
                  touchAction: 'none',
                }}
              >
                <img
                  ref={cropImgRef}
                  src={activeCropSrc}
                  alt="Preview"
                  draggable={false}
                  style={{
                    position: 'absolute',
                    left: `${(box.w - dispW) / 2 + cropOffset.x}px`,
                    top: `${(box.h - dispH) / 2 + cropOffset.y}px`,
                    width: `${dispW}px`,
                    height: `${dispH}px`,
                    maxWidth: 'none',
                    maxHeight: 'none',
                    pointerEvents: 'none',
                  }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '14px' }}>
                <span style={{ fontSize: '13px', color: '#4b5563', whiteSpace: 'nowrap' }}>🔍 Масштаб:</span>
                <input
                  type="range"
                  min="0.3"
                  max="3"
                  step="0.02"
                  value={cropZoom}
                  onChange={(e) => setCropZoom(Number(e.target.value))}
                  style={{ flex: 1, accentColor: '#5b4fe9' }}
                />
                <span style={{ fontSize: '13px', fontWeight: 700, width: '46px', textAlign: 'right' }}>
                  {Math.round(cropZoom * 100)}%
                </span>
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' }}>
                <button
                  type="button"
                  style={{ ...btnStyle(false), padding: '7px 12px', fontSize: '12px' }}
                  onClick={() => applyContainFit(imgNaturalSize.w, imgNaturalSize.h, cropTarget)}
                >
                  ↔ Толық сыйғызу (Барлығы көрінеді)
                </button>
                <button
                  type="button"
                  style={{ ...btnStyle(false), padding: '7px 12px', fontSize: '12px' }}
                  onClick={() => {
                    setCropZoom(1);
                    setCropOffset({ x: 0, y: 0 });
                  }}
                >
                  🔲 Рамканы толтыру (100%)
                </button>
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '18px', justifyContent: 'flex-end' }}>
                <button type="button" style={btnStyle(false)} onClick={() => setCropModalOpen(false)}>
                  Бас тарту
                </button>
                <button type="button" style={btnStyle(true, '#18c139')} onClick={applyCroppedImage}>
                  ✅ Қиып сақтау
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ІС-ШАРА ЖӘНЕ БИЛЕТ САТЫП АЛУ МОДАЛЬДЫ ТЕРЕЗЕСІ */}
      {selectedEvent && (
        <div
          onClick={() => setSelectedEventId(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(17,24,39,0.65)',
            zIndex: 9998,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#ffffff',
              borderRadius: '20px',
              width: '100%',
              maxWidth: '640px',
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: '0 24px 48px rgba(0,0,0,0.22)',
            }}
          >
            <div
              style={{
                ...getMediaBackground(selectedEvent._banner, true),
                height: '220px',
                padding: '20px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                color: '#ffffff',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span
                  style={{
                    background: '#18c139',
                    padding: '4px 12px',
                    borderRadius: '999px',
                    fontSize: '12px',
                    fontWeight: 700,
                  }}
                >
                  {selectedEvent._category}
                </span>
                <button
                  onClick={() => setSelectedEventId(null)}
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    border: 'none',
                    background: 'rgba(255,255,255,0.9)',
                    color: '#111827',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  ✕
                </button>
              </div>

              <div>
                <h2 style={{ margin: 0, fontSize: '24px', fontWeight: 800 }}>{selectedEvent.title}</h2>
                <div style={{ fontSize: '13px', opacity: 0.92, marginTop: '4px' }}>
                  📍 {selectedEvent.venue} • 📅 {new Date(selectedEvent.eventDate).toLocaleString('kk-KZ')}
                </div>
              </div>
            </div>

            <div style={{ padding: '22px' }}>
              <p style={{ margin: '0 0 18px', color: '#4b5563', fontSize: '14px', lineHeight: 1.55 }}>
                {selectedEvent._cleanDescription}
              </p>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: 0, fontSize: '16px' }}>Билет санатын таңдаңыз</h3>
                <span style={{ fontSize: '13px', color: '#6b7280' }}>
                  Шотыңызда: <b style={{ color: '#18c139' }}>{(user.balance ?? 0).toLocaleString('ru-RU')} ₸</b>
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '12px' }}>
                {selectedEvent.tiers.map((tier) => (
                  <div
                    key={tier.id}
                    style={{
                      background: '#f9fafb',
                      border: '1px solid #e5e7eb',
                      borderRadius: '14px',
                      padding: '14px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '15px', color: '#111827' }}>{tier.name}</div>
                      <div style={{ color: '#111827', fontSize: '20px', fontWeight: 800, margin: '6px 0' }}>
                        {tier.price.toLocaleString('ru-RU')} ₸
                      </div>
                      <div style={{ fontSize: '12px', color: '#6b7280', marginBottom: '12px' }}>
                        Қалған орын: <b>{tier.availableSeats}</b> / {tier.totalSeats}
                      </div>
                    </div>
                    <button
                      disabled={tier.availableSeats <= 0}
                      style={btnStyle(tier.availableSeats > 0, '#18c139')}
                      onClick={() => handleBuyTicket(selectedEvent.id, tier.id, tier.price, selectedEvent.title)}
                    >
                      {tier.availableSeats > 0 ? 'Сатып алу' : 'Орын жоқ'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ЖОҒАРҒЫ НАВИГАЦИЯ ПАНЕЛІ */}
      <div style={{ borderBottom: '1px solid #e5e7eb', background: '#ffffff', position: 'sticky', top: 0, zIndex: 50 }}>
        <div
          style={{
            maxWidth: '1120px',
            margin: '0 auto',
            padding: '14px 20px',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '18px' }}>
            <div style={{ cursor: 'pointer' }} onClick={() => setViewerTab('EVENTS')}>
              <BrandLogo />
            </div>
            <span style={{ fontSize: '14px', color: '#374151', fontWeight: 500 }}>Астана ⌄</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {user.role === 'VIEWER' && (
              <>
                <button
                  style={btnStyle(viewerTab === 'EVENTS', '#5b4fe9')}
                  onClick={() => setViewerTab('EVENTS')}
                >
                  Афиша
                </button>
                <button
                  style={btnStyle(viewerTab === 'TICKETS', '#5b4fe9')}
                  onClick={() => setViewerTab('TICKETS')}
                >
                  Менің билеттерім ({myTickets.length})
                </button>
                <button
                  style={btnStyle(viewerTab === 'CABINET', '#18c139')}
                  onClick={() => setViewerTab('CABINET')}
                >
                  💳 {(user.balance ?? 0).toLocaleString('ru-RU')} ₸
                </button>
              </>
            )}

            {/* Кнопка профиля: открывает окно смены ника, логина и пароля */}
            <button
              onClick={openProfileModal}
              title="Жеке профильді өңдеу (ник, логин, құпиясөз)"
              style={{
                background: '#f3f4f6',
                padding: '8px 13px',
                borderRadius: '10px',
                border: '1px solid #e5e7eb',
                fontSize: '13px',
                color: '#111827',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <b>{user.fullName}</b> • <span style={{ color: '#5b4fe9', fontWeight: 600 }}>{roleLabels[user.role]}</span>{' '}
              <span>⚙️</span>
            </button>

            <button
              style={{
                background: '#fef2f2',
                color: '#dc2626',
                border: '1px solid #fecaca',
                padding: '8px 14px',
                borderRadius: '10px',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '13px',
              }}
              onClick={() => saveSession(null)}
            >
              Шығу
            </button>
          </div>
        </div>
      </div>

      <div style={{ maxWidth: '1120px', margin: '0 auto', padding: '18px 20px 48px' }}>
        {user.role !== 'CONTROLLER' && renderUrlScanCard()}

        {notice && (
          <div
            style={{
              padding: '12px 16px',
              borderRadius: '12px',
              marginBottom: '18px',
              background: notice.ok ? '#ecfdf5' : '#fef2f2',
              border: `1px solid ${notice.ok ? '#10b981' : '#ef4444'}`,
              color: notice.ok ? '#065f46' : '#991b1b',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '10px',
              fontSize: '14px',
            }}
          >
            <span>{notice.text}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              {notice.actionLabel && (
                <button
                  onClick={notice.onAction}
                  style={{
                    background: '#18c139',
                    border: 'none',
                    color: '#fff',
                    padding: '6px 12px',
                    borderRadius: '8px',
                    fontWeight: 700,
                    fontSize: '12px',
                    cursor: 'pointer',
                  }}
                >
                  {notice.actionLabel}
                </button>
              )}
              <button
                onClick={() => setNotice(null)}
                style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', fontWeight: 700 }}
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* 1. КӨРЕРМЕН КАБИНЕТІ */}
        {user.role === 'VIEWER' && (
          <div>
            {viewerTab === 'EVENTS' && (
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '12px',
                    marginBottom: '18px',
                  }}
                >
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {FILTER_TABS.map((cat) => {
                      const active = selectedCategory === cat;
                      return (
                        <button
                          key={cat}
                          onClick={() => setSelectedCategory(cat)}
                          style={{
                            background: active ? '#5b4fe9' : '#f5f6f8',
                            color: active ? '#ffffff' : '#1f2937',
                            border: 'none',
                            padding: '8px 16px',
                            borderRadius: '999px',
                            fontSize: '14px',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>

                  <input
                    style={{
                      padding: '8px 14px',
                      borderRadius: '999px',
                      border: '1px solid #e5e7eb',
                      background: '#f5f6f8',
                      fontSize: '13px',
                      width: '240px',
                      outline: 'none',
                    }}
                    placeholder="🔍 Іс-шара немесе орын іздеу..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>

                {activeHero && (
                  <div
                    style={{
                      ...getMediaBackground(activeHero._banner, true),
                      borderRadius: '20px',
                      height: '290px',
                      position: 'relative',
                      padding: '28px 56px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'flex-end',
                      color: '#ffffff',
                      marginBottom: '22px',
                      overflow: 'hidden',
                    }}
                  >
                    {featuredEvents.length > 1 && (
                      <>
                        <button
                          onClick={() => setHeroIndex((prev) => (prev - 1 + featuredEvents.length) % featuredEvents.length)}
                          style={{
                            position: 'absolute',
                            left: '14px',
                            top: '50%',
                            transform: 'translateY(-50%)',
                            width: '36px',
                            height: '36px',
                            borderRadius: '50%',
                            background: '#ffffff',
                            color: '#111827',
                            border: 'none',
                            boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
                            cursor: 'pointer',
                            fontWeight: 800,
                            fontSize: '16px',
                          }}
                        >
                          ‹
                        </button>
                        <button
                          onClick={() => setHeroIndex((prev) => (prev + 1) % featuredEvents.length)}
                          style={{
                            position: 'absolute',
                            right: '14px',
                            top: '50%',
                            transform: 'translateY(-50%)',
                            width: '36px',
                            height: '36px',
                            borderRadius: '50%',
                            background: '#ffffff',
                            color: '#111827',
                            border: 'none',
                            boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
                            cursor: 'pointer',
                            fontWeight: 800,
                            fontSize: '16px',
                          }}
                        >
                          ›
                        </button>
                      </>
                    )}

                    <div style={{ maxWidth: '620px' }}>
                      <span
                        style={{
                          background: '#18c139',
                          padding: '4px 11px',
                          borderRadius: '999px',
                          fontSize: '12px',
                          fontWeight: 700,
                        }}
                      >
                        {activeHero._category}
                      </span>
                      <h2 style={{ margin: '10px 0 6px', fontSize: '30px', fontWeight: 800 }}>{activeHero.title}</h2>
                      <div style={{ fontSize: '14px', opacity: 0.9, marginBottom: '14px' }}>
                        {new Date(activeHero.eventDate).toLocaleString('kk-KZ')} • {activeHero.venue}
                      </div>
                      <button
                        onClick={() => setSelectedEventId(activeHero.id)}
                        style={{
                          background: '#ffffff',
                          color: '#111827',
                          border: 'none',
                          padding: '10px 20px',
                          borderRadius: '12px',
                          fontWeight: 700,
                          fontSize: '14px',
                          cursor: 'pointer',
                        }}
                      >
                        Билет сатып алу ({activeHero._minPrice.toLocaleString('ru-RU')} ₸ бастап)
                      </button>
                    </div>
                  </div>
                )}

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    overflowX: 'auto',
                    paddingBottom: '10px',
                    marginBottom: '22px',
                    borderBottom: '1px solid #f3f4f6',
                  }}
                >
                  <button
                    onClick={() => setSelectedDateKey('ALL')}
                    style={{
                      background: selectedDateKey === 'ALL' ? '#5b4fe9' : '#f5f6f8',
                      color: selectedDateKey === 'ALL' ? '#ffffff' : '#111827',
                      border: '1px solid #e5e7eb',
                      padding: '10px 14px',
                      borderRadius: '12px',
                      fontSize: '13px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    📅 Барлық күндер
                  </button>

                  {sortedDateChips.map(([key, d]) => {
                    const isSelected = selectedDateKey === key;
                    const hasEvent = enrichedEvents.some((ev) => ev._dateKey === key);
                    return (
                      <button
                        key={key}
                        onClick={() => setSelectedDateKey(isSelected ? 'ALL' : key)}
                        style={{
                          minWidth: '52px',
                          padding: '7px 10px',
                          borderRadius: '12px',
                          border: isSelected ? '1px solid #5b4fe9' : '1px solid transparent',
                          background: isSelected ? '#eef2ff' : 'transparent',
                          color: isSelected ? '#5b4fe9' : '#111827',
                          cursor: 'pointer',
                          textAlign: 'center',
                          position: 'relative',
                        }}
                      >
                        <div style={{ fontSize: '11px', color: '#6b7280' }}>{KAZ_WEEKDAYS[d.getDay()]}</div>
                        <div style={{ fontSize: '15px', fontWeight: 700 }}>{d.getDate()}</div>
                        <div style={{ fontSize: '10px', color: '#9ca3af' }}>{KAZ_MONTHS[d.getMonth()].slice(0, 3)}</div>
                        {hasEvent && (
                          <span
                            style={{
                              width: '5px',
                              height: '5px',
                              borderRadius: '50%',
                              background: '#18c139',
                              display: 'block',
                              margin: '2px auto 0',
                            }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '16px' }}>
                  <h2 style={{ margin: 0, fontSize: '22px', fontWeight: 800 }}>
                    {selectedCategory === 'Барлығы' ? 'Афиша' : selectedCategory}
                  </h2>
                  <span style={{ fontSize: '13px', color: '#5b4fe9', fontWeight: 600 }}>
                    барлығы {filteredEvents.length} ›
                  </span>
                </div>

                {filteredEvents.length === 0 && (
                  <div style={{ ...cardStyle, textAlign: 'center', color: '#6b7280', padding: '40px 20px' }}>
                    Таңдалған сүзгі бойынша іс-шаралар табылмады.
                  </div>
                )}

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(225px, 1fr))',
                    gap: '20px',
                  }}
                >
                  {filteredEvents.map((ev) => (
                    <div
                      key={ev.id}
                      onClick={() => setSelectedEventId(ev.id)}
                      style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column' }}
                    >
                      <div
                        style={{
                          ...getMediaBackground(ev._poster, false),
                          aspectRatio: '2 / 3',
                          borderRadius: '14px',
                          position: 'relative',
                          padding: '12px',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          overflow: 'hidden',
                          boxShadow: '0 4px 14px rgba(17, 24, 39, 0.08)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                          <span
                            style={{
                              background: '#18c139',
                              color: '#ffffff',
                              padding: '4px 10px',
                              borderRadius: '999px',
                              fontSize: '11px',
                              fontWeight: 700,
                            }}
                          >
                            {ev._category}
                          </span>
                        </div>

                        {!ev._poster?.startsWith('data:image') && !ev._poster?.startsWith('http') && (
                          <div style={{ color: '#ffffff', padding: '6px' }}>
                            <div style={{ fontSize: '18px', fontWeight: 800, lineHeight: 1.25 }}>{ev.title}</div>
                            <div style={{ fontSize: '12px', opacity: 0.8, marginTop: '6px' }}>{ev.venue}</div>
                          </div>
                        )}

                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                          <span
                            style={{
                              background: 'rgba(17, 24, 39, 0.78)',
                              color: '#ffffff',
                              padding: '4px 9px',
                              borderRadius: '8px',
                              fontSize: '12px',
                              fontWeight: 700,
                            }}
                          >
                            {ev._minPrice.toLocaleString('ru-RU')} ₸
                          </span>
                        </div>
                      </div>

                      <div style={{ paddingTop: '10px' }}>
                        <div style={{ fontWeight: 700, fontSize: '15px', color: '#111827', lineHeight: 1.3 }}>
                          {ev.title}
                        </div>
                        <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '3px' }}>
                          {ev.venue} • {new Date(ev.eventDate).toLocaleDateString('kk-KZ')}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {viewerTab === 'TICKETS' && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
                  <h2 style={{ fontSize: '21px', margin: 0 }}>🎫 Менің электронды QR-билеттерім ({myTickets.length})</h2>
                  <button style={btnStyle(true, '#5b4fe9')} onClick={() => setViewerTab('EVENTS')}>
                    + Афишаға өту
                  </button>
                </div>

                {myTickets.length === 0 && (
                  <div style={{ ...cardStyle, textAlign: 'center', padding: '40px 20px' }}>
                    <p style={{ color: '#6b7280', marginTop: 0 }}>Сізде әзірге сатып алынған билет жоқ.</p>
                    <button style={btnStyle(true, '#18c139')} onClick={() => setViewerTab('EVENTS')}>
                      Билет таңдау
                    </button>
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '16px' }}>
                  {myTickets.map((t) => {
                    const qrLink = `${window.location.origin}/?scan=${t.qrToken}`;
                    return (
                      <div
                        key={t.id}
                        style={{
                          ...cardStyle,
                          border: t.status === 'VALID' ? '1px solid #18c139' : '1px solid #e5e7eb',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                          <strong style={{ fontSize: '16px', color: '#111827' }}>{t.event.title}</strong>
                          <span
                            style={{
                              padding: '4px 10px',
                              borderRadius: '999px',
                              fontSize: '11px',
                              fontWeight: 700,
                              background: t.status === 'VALID' ? '#ecfdf5' : '#fef2f2',
                              color: t.status === 'VALID' ? '#059669' : '#dc2626',
                            }}
                          >
                            {t.status === 'VALID' ? 'ЖАРАМДЫ' : 'ПАЙДАЛАНЫЛҒАН'}
                          </span>
                        </div>

                        <div style={{ fontSize: '13px', color: '#6b7280', marginBottom: '4px' }}>📍 {t.event.venue}</div>
                        <div style={{ fontSize: '13px', color: '#6b7280', marginBottom: '14px' }}>
                          Санат: <b style={{ color: '#111827' }}>{t.tier.name}</b> •{' '}
                          <b style={{ color: '#111827' }}>{t.tier.price.toLocaleString('ru-RU')} ₸</b>
                        </div>

                        <div style={{ borderTop: '1px dashed #d1d5db', margin: '12px 0' }} />

                        <div
                          style={{
                            background: '#f9fafb',
                            border: '1px solid #e5e7eb',
                            padding: '12px',
                            borderRadius: '14px',
                            width: 'fit-content',
                            margin: '0 auto',
                          }}
                        >
                          <QRCodeSVG value={qrLink} size={160} />
                        </div>

                        <div style={{ fontSize: '11px', color: '#9ca3af', textAlign: 'center', marginTop: '8px', wordBreak: 'break-all' }}>
                          {t.qrToken}
                        </div>
                        <button
                          style={{ ...btnStyle(false), width: '100%', marginTop: '10px', fontSize: '12px' }}
                          onClick={() => {
                            navigator.clipboard.writeText(t.qrToken);
                            setNotice({ ok: true, text: 'Билет коды көшірілді!' });
                          }}
                        >
                          📋 Кодты көшіру
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {viewerTab === 'CABINET' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '18px' }}>
                <div>
                  <div
                    style={{
                      background: 'linear-gradient(135deg, #1f2937 0%, #111827 100%)',
                      borderRadius: '20px',
                      padding: '24px',
                      marginBottom: '16px',
                      color: '#ffffff',
                      boxShadow: '0 10px 25px rgba(17,24,39,0.15)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '12px', color: '#9ca3af', letterSpacing: '1px', fontWeight: 700 }}>
                        QAZAQBILET WALLET
                      </span>
                      <span style={{ fontWeight: 800, fontSize: '14px', color: '#18c139' }}>
                        {getCardNetwork(rawCardDigits)}
                      </span>
                    </div>

                    <div style={{ margin: '22px 0 6px', fontSize: '13px', color: '#9ca3af' }}>Ағымдағы баланс:</div>
                    <div style={{ fontSize: '34px', fontWeight: 800, color: '#ffffff' }}>
                      {(user.balance ?? 0).toLocaleString('ru-RU')} ₸
                    </div>

                    <div style={{ marginTop: '22px', fontFamily: 'monospace', fontSize: '17px', letterSpacing: '2px' }}>
                      {cardNumber || '•••• •••• •••• ••••'}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '12px', fontSize: '12px', color: '#9ca3af' }}>
                      <span>{user.fullName.toUpperCase()}</span>
                      <span>CVV: {cardCvv ? '•••' : '---'}</span>
                    </div>
                  </div>

                  <div style={cardStyle}>
                    <h3 style={{ marginTop: 0, fontSize: '16px' }}>🧾 Соңғы операциялар</h3>
                    {walletHistory.length === 0 && (
                      <p style={{ color: '#6b7280', fontSize: '13px', marginBottom: 0 }}>
                        Шотты толтырыңыз немесе билет сатып алыңыз — операциялар осында көрінеді.
                      </p>
                    )}
                    {walletHistory.map((item) => (
                      <div
                        key={item.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          padding: '8px 0',
                          borderBottom: '1px solid #f3f4f6',
                          fontSize: '13px',
                        }}
                      >
                        <div>
                          <div>{item.title}</div>
                          <div style={{ fontSize: '11px', color: '#9ca3af' }}>{item.time}</div>
                        </div>
                        <div style={{ fontWeight: 700, color: item.type === 'IN' ? '#059669' : '#dc2626' }}>
                          {item.type === 'IN' ? '+' : '-'}
                          {item.amount.toLocaleString('ru-RU')} ₸
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div style={cardStyle}>
                  <h2 style={{ marginTop: 0, fontSize: '20px' }}>💳 Банк картасымен шотты толтыру</h2>
                  <p style={{ color: '#6b7280', fontSize: '13px', marginTop: 0 }}>
                    16 таңбалы карта нөмірін, артқы бетіндегі 3 санды (CVV) және соманы енгізіңіз.
                  </p>

                  <form onSubmit={handleTopUp}>
                    <label style={{ fontSize: '13px', color: '#4b5563', fontWeight: 500 }}>Карта нөмірі (16 сан)</label>
                    <input
                      required
                      type="text"
                      inputMode="numeric"
                      maxLength={19}
                      style={{ ...inputStyle, fontFamily: 'monospace', fontSize: '16px', letterSpacing: '1px' }}
                      placeholder="4400 4301 2345 6789"
                      value={cardNumber}
                      onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                    />

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '12px' }}>
                      <div>
                        <label style={{ fontSize: '13px', color: '#4b5563', fontWeight: 500 }}>CVV (3 сан)</label>
                        <input
                          required
                          type="password"
                          inputMode="numeric"
                          maxLength={3}
                          style={{ ...inputStyle, textAlign: 'center', fontSize: '16px', letterSpacing: '3px' }}
                          placeholder="123"
                          value={cardCvv}
                          onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 3))}
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '13px', color: '#4b5563', fontWeight: 500 }}>Толтыру сомасы (₸)</label>
                        <input
                          required
                          type="text"
                          inputMode="numeric"
                          style={{ ...inputStyle, fontSize: '16px', fontWeight: 700 }}
                          placeholder="Мысалы: 20000"
                          value={topUpAmount}
                          onChange={(e) => {
                            const raw = e.target.value.replace(/\D/g, '');
                            setTopUpAmount(raw.replace(/^0+(?=\d)/, ''));
                          }}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
                      {['5000', '10000', '20000', '50000'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          style={{ ...btnStyle(topUpAmount === preset, '#5b4fe9'), padding: '6px 12px', fontSize: '12px' }}
                          onClick={() => setTopUpAmount(preset)}
                        >
                          +{Number(preset).toLocaleString('ru-RU')} ₸
                        </button>
                      ))}
                    </div>

                    <button type="submit" style={{ ...btnStyle(true, '#18c139'), width: '100%', fontSize: '15px' }}>
                      ✅ Шотқа аудару ({Number(topUpAmount || 0).toLocaleString('ru-RU')} ₸)
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 2. ҰЙЫМДАСТЫРУШЫ КАБИНЕТІ (ЖАСАУ ЖӘНЕ БАР АФИШАНЫ ӨҢДЕУ) */}
        {user.role === 'ORGANIZER' && (
          <div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px', marginBottom: '20px' }}>
              <div style={cardStyle}>
                <div style={{ color: '#6b7280', fontSize: '13px' }}>Менің іс-шараларым</div>
                <div style={{ fontSize: '26px', fontWeight: 800, marginTop: '4px' }}>{myEvents.length}</div>
              </div>
              <div style={cardStyle}>
                <div style={{ color: '#6b7280', fontSize: '13px' }}>Сатылған билеттер</div>
                <div style={{ fontSize: '26px', fontWeight: 800, color: '#5b4fe9', marginTop: '4px' }}>{totalSold} дана</div>
              </div>
              <div style={cardStyle}>
                <div style={{ color: '#6b7280', fontSize: '13px' }}>Пайдаланылған (Кірген)</div>
                <div style={{ fontSize: '26px', fontWeight: 800, color: '#0284c7', marginTop: '4px' }}>{totalUsed} дана</div>
              </div>
              <div style={cardStyle}>
                <div style={{ color: '#6b7280', fontSize: '13px' }}>Жалпы түсім (Табыс)</div>
                <div style={{ fontSize: '26px', fontWeight: 800, color: '#18c139', marginTop: '4px' }}>
                  {totalRevenue.toLocaleString('ru-RU')} ₸
                </div>
              </div>
            </div>

            <div
              style={{
                ...cardStyle,
                border: editingEventId ? '2px solid #5b4fe9' : '1px solid #e5e7eb',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
                <h2 style={{ margin: 0 }}>
                  {editingEventId ? `✏️ Іс-шараны өңдеу (#${editingEventId})` : '🎪 Жаңа іс-шара жасау'}
                </h2>
                {editingEventId && (
                  <button type="button" style={btnStyle(false)} onClick={resetEventForm}>
                    ✕ Өңдеуден бас тарту (Жаңасын жасау)
                  </button>
                )}
              </div>

              <form onSubmit={handleSaveEvent}>
                <label style={{ fontSize: '13px', color: '#4b5563', fontWeight: 500 }}>Іс-шара атауы</label>
                <input
                  required
                  style={inputStyle}
                  placeholder="Мысалы: Великая Италия немесе Абай операсы"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />

                <label style={{ fontSize: '13px', color: '#4b5563', fontWeight: 500 }}>
                  Іс-шара бағыты (Санаты) — дайын түймені басыңыз немесе өзіңіз жазыңыз
                </label>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', margin: '6px 0 10px' }}>
                  {CATEGORY_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCategoryInput(preset)}
                      style={{
                        background: detectedFormCategory === preset ? '#5b4fe9' : '#f3f4f6',
                        color: detectedFormCategory === preset ? '#ffffff' : '#1f2937',
                        border: 'none',
                        padding: '6px 14px',
                        borderRadius: '999px',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  required
                  style={{ ...inputStyle, marginBottom: '6px' }}
                  placeholder="Мысалы: Кино, Концерт, Опера, Театр, Стенд-ап, Спорт немесе басқа..."
                  value={categoryInput}
                  onChange={(e) => setCategoryInput(e.target.value)}
                />
                <div style={{ fontSize: '12px', color: '#6b7280', marginBottom: '14px' }}>
                  Афишада орналасатын бөлім: <b style={{ color: '#5b4fe9' }}>{detectedFormCategory}</b>
                  {detectedFormCategory === 'Басқа' && ' (ұсынылған тізімнен тыс санат автоматты түрде «Басқа» бөліміне түседі)'}
                </div>

                <label style={{ fontSize: '13px', color: '#4b5563', fontWeight: 500 }}>Сипаттамасы</label>
                <input
                  required
                  style={inputStyle}
                  placeholder="Бағдарлама немесе қойылым туралы қысқаша ақпарат"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label style={{ fontSize: '13px', color: '#4b5563', fontWeight: 500 }}>Өтетін орны</label>
                    <input
                      required
                      style={inputStyle}
                      placeholder="Мысалы: Astana Opera / Астана Арена"
                      value={venue}
                      onChange={(e) => setVenue(e.target.value)}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '13px', color: '#4b5563', fontWeight: 500 }}>Күні мен уақыты</label>
                    <input
                      required
                      type="datetime-local"
                      style={inputStyle}
                      value={eventDate}
                      onChange={(e) => setEventDate(e.target.value)}
                    />
                  </div>
                </div>

                <label style={{ fontSize: '13px', color: '#4b5563', fontWeight: 600, display: 'block', marginBottom: '8px' }}>
                  🖼 Афиша мен жоғарғы баннер суреттері (екі нұсқаны бөлек жүктеуге болады)
                </label>

                <input
                  ref={posterInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => handleMediaFileSelect(e, 'POSTER')}
                />
                <input
                  ref={bannerInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => handleMediaFileSelect(e, 'BANNER')}
                />

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                    gap: '14px',
                    marginBottom: '14px',
                  }}
                >
                  <div
                    style={{
                      background: '#f9fafb',
                      border: posterImage ? '1.5px solid #18c139' : '1px solid #e5e7eb',
                      borderRadius: '14px',
                      padding: '14px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '14px', color: '#111827' }}>
                        1. Карточка афишасы (Тік 2:3)
                      </div>
                      <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '2px', marginBottom: '10px' }}>
                        Афиша тізіміндегі вертикаль постер карточкасы үшін
                      </div>

                      {posterImage ? (
                        <div
                          style={{
                            ...getMediaBackground(posterImage, false),
                            width: '120px',
                            height: '180px',
                            borderRadius: '10px',
                            marginBottom: '10px',
                            boxShadow: '0 4px 10px rgba(0,0,0,0.12)',
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: '120px',
                            height: '180px',
                            borderRadius: '10px',
                            border: '1.5px dashed #cbd5e1',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '12px',
                            color: '#6b7280',
                            textAlign: 'center',
                            padding: '8px',
                            marginBottom: '10px',
                          }}
                        >
                          2:3 Постер жүктелмеген
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        style={{ ...btnStyle(true, '#5b4fe9'), padding: '7px 12px', fontSize: '12px' }}
                        onClick={() => posterInputRef.current?.click()}
                      >
                        {posterImage ? '🔄 Ауыстыру' : '📤 Постер жүктеу'}
                      </button>
                      {rawPosterSrc && (
                        <button
                          type="button"
                          style={{ ...btnStyle(false), padding: '7px 10px', fontSize: '12px' }}
                          onClick={() => openCropEditor(rawPosterSrc, 'POSTER')}
                        >
                          ✂️ Қайта қию
                        </button>
                      )}
                      {posterImage && (
                        <button
                          type="button"
                          style={{ ...btnStyle(false), padding: '7px 10px', fontSize: '12px', color: '#dc2626' }}
                          onClick={() => {
                            setPosterImage(null);
                            setRawPosterSrc(null);
                          }}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>

                  <div
                    style={{
                      background: '#f9fafb',
                      border: bannerImage ? '1.5px solid #18c139' : '1px solid #e5e7eb',
                      borderRadius: '14px',
                      padding: '14px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '14px', color: '#111827' }}>
                        2. Жоғарғы кең баннер (16:9)
                      </div>
                      <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '2px', marginBottom: '10px' }}>
                        Сайттың жоғарғы слайдері мен терезе тақырыбы үшін
                      </div>

                      {bannerImage ? (
                        <div
                          style={{
                            ...getMediaBackground(bannerImage, false),
                            width: '100%',
                            maxWidth: '280px',
                            aspectRatio: '16 / 9',
                            borderRadius: '10px',
                            marginBottom: '10px',
                            boxShadow: '0 4px 10px rgba(0,0,0,0.12)',
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: '100%',
                            maxWidth: '280px',
                            aspectRatio: '16 / 9',
                            borderRadius: '10px',
                            border: '1.5px dashed #cbd5e1',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '12px',
                            color: '#6b7280',
                            textAlign: 'center',
                            padding: '8px',
                            marginBottom: '10px',
                          }}
                        >
                          16:9 Баннер жүктелмеген
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        style={{ ...btnStyle(true, '#5b4fe9'), padding: '7px 12px', fontSize: '12px' }}
                        onClick={() => bannerInputRef.current?.click()}
                      >
                        {bannerImage ? '🔄 Ауыстыру' : '📤 Баннер жүктеу'}
                      </button>
                      {rawBannerSrc && (
                        <button
                          type="button"
                          style={{ ...btnStyle(false), padding: '7px 10px', fontSize: '12px' }}
                          onClick={() => openCropEditor(rawBannerSrc, 'BANNER')}
                        >
                          ✂️ Қайта қию
                        </button>
                      )}
                      {bannerImage && (
                        <button
                          type="button"
                          style={{ ...btnStyle(false), padding: '7px 10px', fontSize: '12px', color: '#dc2626' }}
                          onClick={() => {
                            setBannerImage(null);
                            setRawBannerSrc(null);
                          }}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {(!posterImage || !bannerImage) && (
                  <div style={{ marginBottom: '12px' }}>
                    <label style={{ fontSize: '12px', color: '#6b7280', display: 'block', marginBottom: '4px' }}>
                      Сурет жүктелмеген бөлікке қолданылатын резервтік фон:
                    </label>
                    <select style={inputStyle} value={fallbackGradient} onChange={(e) => setFallbackGradient(e.target.value)}>
                      {COVERS.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <h4 style={{ margin: '8px 0' }}>Орын санаттары мен бағалар</h4>
                {tiers.map((tier, idx) => (
                  <div key={tier.id || idx} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr auto', gap: '8px', alignItems: 'start' }}>
                    <input
                      required
                      style={inputStyle}
                      placeholder="Санат (мыс. VIP, Стандарт)"
                      value={tier.name}
                      onChange={(e) => {
                        const copy = tiers.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item));
                        setTiers(copy);
                      }}
                    />
                    <input
                      required
                      type="text"
                      inputMode="numeric"
                      style={inputStyle}
                      placeholder="Бағасы (₸)"
                      value={tier.price}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/\D/g, '');
                        const cleaned = raw.replace(/^0+(?=\d)/, '');
                        const copy = tiers.map((item, i) => (i === idx ? { ...item, price: cleaned } : item));
                        setTiers(copy);
                      }}
                    />
                    <input
                      required
                      type="text"
                      inputMode="numeric"
                      style={inputStyle}
                      placeholder="Орын саны"
                      value={tier.totalSeats}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/\D/g, '');
                        const cleaned = raw.replace(/^0+(?=\d)/, '');
                        const copy = tiers.map((item, i) => (i === idx ? { ...item, totalSeats: cleaned } : item));
                        setTiers(copy);
                      }}
                    />
                    {tiers.length > 1 && (
                      <button
                        type="button"
                        style={{ ...btnStyle(true, '#dc2626'), padding: '11px 12px' }}
                        onClick={() => setTiers(tiers.filter((_, i) => i !== idx))}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}

                <div style={{ display: 'flex', gap: '10px', marginTop: '6px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    style={btnStyle(false)}
                    onClick={() => setTiers([...tiers, { name: 'Фан-зона', price: '10000', totalSeats: '30' }])}
                  >
                    + Санат қосу
                  </button>
                  <button type="submit" style={btnStyle(true, editingEventId ? '#5b4fe9' : '#18c139')}>
                    {editingEventId ? '💾 Өзгерістерді сақтау' : 'Іс-шараны жариялау'}
                  </button>
                </div>
              </form>
            </div>

            <h3>📋 Менің жариялаған іс-шараларым ({myEvents.length})</h3>
            {myEvents.map((ev) => {
              const evSold = ev.tickets?.length || 0;
              const evUsed = (ev.tickets || []).filter((t) => t.status === 'USED').length;
              return (
                <div
                  key={ev.id}
                  style={{
                    ...cardStyle,
                    border: editingEventId === ev.id ? '2px solid #5b4fe9' : '1px solid #e5e7eb',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span
                          style={{
                            background: '#eef2ff',
                            color: '#5b4fe9',
                            padding: '3px 10px',
                            borderRadius: '999px',
                            fontSize: '12px',
                            fontWeight: 700,
                          }}
                        >
                          {ev._category}
                        </span>
                        <strong style={{ fontSize: '17px' }}>{ev.title}</strong>
                      </div>
                      <div style={{ fontSize: '13px', color: '#6b7280', marginTop: '4px' }}>
                        📍 {ev.venue} • Сатылған: <b style={{ color: '#5b4fe9' }}>{evSold}</b> • Пайдаланылған:{' '}
                        <b style={{ color: '#0284c7' }}>{evUsed}</b>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <button style={btnStyle(true, '#5b4fe9')} onClick={() => startEditEvent(ev)}>
                        ✏️ Өңдеу
                      </button>
                      <button
                        style={btnStyle(false)}
                        onClick={() => setExpandedEventId(expandedEventId === ev.id ? null : ev.id)}
                      >
                        {expandedEventId === ev.id ? 'Жасыру' : 'Сатып алушылар'}
                      </button>
                      <button style={btnStyle(true, '#dc2626')} onClick={() => handleDeleteEvent(ev.id)}>
                        Өшіру
                      </button>
                    </div>
                  </div>

                  {expandedEventId === ev.id && (
                    <div style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px solid #f3f4f6', fontSize: '13px' }}>
                      {(!ev.tickets || ev.tickets.length === 0) && (
                        <div style={{ color: '#6b7280' }}>Әзірге билет сатып алынбаған.</div>
                      )}
                      {(ev.tickets || []).map((t) => (
                        <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0' }}>
                          <span>
                            👤 <b>{t.viewer?.fullName}</b> — {t.tier?.name} ({t.tier?.price.toLocaleString('ru-RU')} ₸)
                          </span>
                          <span style={{ color: t.status === 'VALID' ? '#059669' : '#dc2626', fontWeight: 600 }}>
                            {t.status === 'VALID' ? 'Жарамды' : 'Кірді (Пайдаланылған)'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* 3. БАҚЫЛАУШЫ КАБИНЕТІ */}
        {user.role === 'CONTROLLER' && (
          <div>
            <div style={cardStyle}>
              <h2 style={{ marginTop: 0 }}>📱 Кіреберістегі QR-кодты тексеру</h2>
              <p style={{ color: '#6b7280', fontSize: '14px' }}>
                Көрерменнің QR-кодын камерамен түсіріңіз, видео-сканерді қосыңыз немесе кодын қолмен енгізіңіз.
              </p>

              <div id="qr-file-scanner" style={{ display: 'none' }} />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                style={{ display: 'none' }}
                onChange={handleQrImageScan}
              />

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '14px' }}>
                <button style={btnStyle(true, '#18c139')} onClick={() => fileInputRef.current?.click()}>
                  📸 Фото / Камера арқылы QR сканерлеу
                </button>

                {!cameraActive ? (
                  <button style={btnStyle(true, '#5b4fe9')} onClick={startCamera}>
                    🎥 Видео-камераны қосу (localhost / HTTPS)
                  </button>
                ) : (
                  <button style={btnStyle(true, '#dc2626')} onClick={stopCamera}>
                    ⏹ Камераны өшіру
                  </button>
                )}
              </div>

              {cameraActive && <div id="qr-reader" style={{ maxWidth: '340px', marginBottom: '14px' }} />}

              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  style={{ ...inputStyle, marginBottom: 0 }}
                  placeholder="QR-токенді енгізіңіз (мысалы: QR-...)"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                />
                <button style={btnStyle(true, '#18c139')} onClick={() => verifyQrToken(manualCode)}>
                  Тексеру және өшіру
                </button>
              </div>

              {scanResult && (
                <div
                  style={{
                    marginTop: '16px',
                    padding: '16px',
                    borderRadius: '12px',
                    background: scanResult.isValid ? '#ecfdf5' : '#fef2f2',
                    border: `2px solid ${scanResult.isValid ? '#10b981' : '#ef4444'}`,
                    color: scanResult.isValid ? '#065f46' : '#991b1b',
                  }}
                >
                  <div style={{ fontSize: '18px', fontWeight: 800 }}>
                    {scanResult.isValid ? '✅ ӨТУГЕ РҰҚСАТ' : '⛔ КІРУГЕ ТЫЙЫМ САЛЫНДЫ'}
                  </div>
                  <div style={{ marginTop: '6px' }}>{scanResult.message}</div>
                  {scanResult.ticket && (
                    <div style={{ marginTop: '8px', fontSize: '13px' }}>
                      Іс-шара: <b>{scanResult.ticket.event.title}</b> • Санат: <b>{scanResult.ticket.tier.name}</b> • Көрермен:{' '}
                      <b>{scanResult.ticket.viewer.fullName}</b>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div style={cardStyle}>
              <h3 style={{ marginTop: 0 }}>📋 Тексеру журналы (CheckInLogs)</h3>
              {logs.length === 0 && <p style={{ color: '#6b7280' }}>Әзірге сканерлеу жазбалары жоқ.</p>}
              {logs.map((l) => (
                <div
                  key={l.id}
                  style={{
                    padding: '10px',
                    borderBottom: '1px solid #f3f4f6',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                    fontSize: '13px',
                  }}
                >
                  <div>
                    <span style={{ fontWeight: 700, color: l.isValid ? '#059669' : '#dc2626' }}>
                      {l.isValid ? '✔ Жарамды' : '✖ Қате / Қайталанған'}
                    </span>{' '}
                    — {l.message}
                    <div style={{ color: '#9ca3af', fontSize: '11px' }}>
                      Код: {l.scannedToken} • Тексерген: {l.controller?.fullName}
                    </div>
                  </div>
                  <div style={{ color: '#6b7280', whiteSpace: 'nowrap' }}>
                    {new Date(l.scannedAt).toLocaleTimeString('kk-KZ')}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 4. БАС ӘКІМШІ (ADMIN) КАБИНЕТІ */}
        {user.role === 'ADMIN' && (
          <div>
            {/* Жалпы статистика */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px', marginBottom: '20px' }}>
              <div style={cardStyle}>
                <div style={{ color: '#6b7280', fontSize: '13px' }}>Барлық тіркелгендер</div>
                <div style={{ fontSize: '26px', fontWeight: 800, marginTop: '4px' }}>{allUsers.length}</div>
              </div>
              <div style={cardStyle}>
                <div style={{ color: '#6b7280', fontSize: '13px' }}>👤 Көрермендер</div>
                <div style={{ fontSize: '26px', fontWeight: 800, color: '#18c139', marginTop: '4px' }}>
                  {viewersList.length}
                </div>
              </div>
              <div style={cardStyle}>
                <div style={{ color: '#6b7280', fontSize: '13px' }}>🎪 Ұйымдастырушылар</div>
                <div style={{ fontSize: '26px', fontWeight: 800, color: '#5b4fe9', marginTop: '4px' }}>
                  {organizersList.length}
                </div>
              </div>
              <div style={cardStyle}>
                <div style={{ color: '#6b7280', fontSize: '13px' }}>📱 Бақылаушылар (QR)</div>
                <div style={{ fontSize: '26px', fontWeight: 800, color: '#0284c7', marginTop: '4px' }}>
                  {controllersList.length}
                </div>
              </div>
            </div>

            {/* 3 рөлге бөлінген қойындылар */}
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '18px' }}>
              <button
                style={btnStyle(adminRoleTab === 'VIEWER', '#18c139')}
                onClick={() => {
                  setAdminRoleTab('VIEWER');
                  setEditingStaff(null);
                }}
              >
                👤 Көрермендер ({viewersList.length})
              </button>
              <button
                style={btnStyle(adminRoleTab === 'ORGANIZER', '#5b4fe9')}
                onClick={() => {
                  setAdminRoleTab('ORGANIZER');
                  setEditingStaff(null);
                }}
              >
                🎪 Ұйымдастырушылар ({organizersList.length})
              </button>
              <button
                style={btnStyle(adminRoleTab === 'CONTROLLER', '#0284c7')}
                onClick={() => {
                  setAdminRoleTab('CONTROLLER');
                  setEditingStaff(null);
                }}
              >
                📱 Бақылаушылар ({controllersList.length})
              </button>
            </div>

            {/* Ұйымдастырушы мен Бақылаушы қойындысында жаңа қызметкер қосу формасы */}
            {(adminRoleTab === 'ORGANIZER' || adminRoleTab === 'CONTROLLER') && (
              <div style={cardStyle}>
                <h3 style={{ marginTop: 0 }}>
                  {adminRoleTab === 'ORGANIZER'
                    ? '➕ Жаңа ұйымдастырушы тіркеу'
                    : '➕ Жаңа QR-бақылаушы тіркеу'}
                </h3>
                <form onSubmit={handleCreateStaff}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
                    <input
                      required
                      style={inputStyle}
                      placeholder="Аты-жөні (мыс. Әлихан)"
                      value={newStaffForm.fullName}
                      onChange={(e) => setNewStaffForm({ ...newStaffForm, fullName: e.target.value })}
                    />
                    <input
                      required
                      style={inputStyle}
                      placeholder="Логин (мыс. org2 немесе ctrl2)"
                      value={newStaffForm.email}
                      onChange={(e) => setNewStaffForm({ ...newStaffForm, email: e.target.value })}
                    />
                    <input
                      required
                      type="text"
                      style={inputStyle}
                      placeholder="Құпиясөз (мыс. 1234)"
                      value={newStaffForm.password}
                      onChange={(e) => setNewStaffForm({ ...newStaffForm, password: e.target.value })}
                    />
                  </div>
                  <button type="submit" style={btnStyle(true, '#18c139')}>
                    ✅ Дерекқорға қосу
                  </button>
                </form>
              </div>
            )}

            {/* Ұйымдастырушыны немесе Бақылаушыны өңдеу формасы */}
            {editingStaff && (
              <div style={{ ...cardStyle, border: '2px solid #5b4fe9', background: '#f5f3ff' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <h3 style={{ margin: 0 }}>✏️ Қызметкер деректерін өңдеу (#{editingStaff.id})</h3>
                  <button
                    type="button"
                    style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '16px' }}
                    onClick={() => setEditingStaff(null)}
                  >
                    ✕
                  </button>
                </div>
                <form onSubmit={handleUpdateStaff}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
                    <div>
                      <label style={{ fontSize: '12px', color: '#4b5563' }}>Аты-жөні</label>
                      <input
                        required
                        style={inputStyle}
                        value={editingStaff.fullName}
                        onChange={(e) => setEditingStaff({ ...editingStaff, fullName: e.target.value })}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', color: '#4b5563' }}>Логин</label>
                      <input
                        required
                        style={inputStyle}
                        value={editingStaff.email}
                        onChange={(e) => setEditingStaff({ ...editingStaff, email: e.target.value })}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', color: '#4b5563' }}>Жаңа құпиясөз (өзгертпесеңіз бос қалдырыңыз)</label>
                      <input
                        type="text"
                        style={inputStyle}
                        placeholder="Жаңа құпиясөз..."
                        value={editingStaff.password}
                        onChange={(e) => setEditingStaff({ ...editingStaff, password: e.target.value })}
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button type="submit" style={btnStyle(true, '#5b4fe9')}>
                      💾 Сақтау
                    </button>
                    <button type="button" style={btnStyle(false)} onClick={() => setEditingStaff(null)}>
                      Бас тарту
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* Таңдалған рөл бойынша тізім */}
            <div style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                <h3 style={{ margin: 0 }}>
                  {adminRoleTab === 'VIEWER'
                    ? `👤 Тіркелген көрермендер тізімі (${viewersList.length})`
                    : adminRoleTab === 'ORGANIZER'
                      ? `🎪 Ұйымдастырушылар тізімі (${organizersList.length})`
                      : `📱 QR-бақылаушылар тізімі (${controllersList.length})`}
                </h3>
                {adminRoleTab === 'VIEWER' && (
                  <span style={{ fontSize: '12px', color: '#6b7280' }}>
                    🔒 Қауіпсіздік ережесі: көрермендердің құпиясөзін тек өздері профильде ауыстыра алады
                  </span>
                )}
              </div>

              {activeAdminUsersList.length === 0 && (
                <p style={{ color: '#6b7280', fontSize: '14px' }}>Бұл санатта әзірге пайдаланушылар жоқ.</p>
              )}

              {activeAdminUsersList.map((u) => (
                <div
                  key={u.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '10px',
                    padding: '12px 0',
                    borderBottom: '1px solid #f3f4f6',
                    fontSize: '14px',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, color: '#111827' }}>
                      {u.fullName}{' '}
                      <span style={{ fontWeight: 500, color: '#5b4fe9' }}>({u.email})</span>
                    </div>
                    <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '2px' }}>
                      ID: #{u.id}
                      {u.role === 'VIEWER' && (
                        <>
                          {' '}
                          • Баланс: <b style={{ color: '#18c139' }}>{(u.balance ?? 0).toLocaleString('ru-RU')} ₸</b> •
                          Сатып алған билеттері: <b>{u._count?.tickets ?? 0}</b>
                        </>
                      )}
                      {u.role === 'ORGANIZER' && (
                        <>
                          {' '}
                          • Жариялаған іс-шаралары: <b>{u._count?.events ?? 0}</b>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Логин/пароль редактирование доступно только для Организаторов и Контролёров */}
                  {u.role !== 'VIEWER' && (
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        style={btnStyle(false)}
                        onClick={() =>
                          setEditingStaff({
                            id: u.id,
                            fullName: u.fullName,
                            email: u.email,
                            password: '',
                            role: u.role,
                          })
                        }
                      >
                        ✏️ Логин / Құпиясөз
                      </button>
                      <button
                        style={{ ...btnStyle(true, '#dc2626'), padding: '8px 12px' }}
                        onClick={() => handleDeleteUserByAdmin(u)}
                      >
                        Өшіру
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
