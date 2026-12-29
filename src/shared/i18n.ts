import type {
  AppLanguage,
  AppTheme,
  ChatRole,
  OverlayPosition,
  OverlayTheme,
} from './chatLogic.ts';

export interface AppTranslations {
  nav: {
    console: string;
    alertHud: string;
    sendTestAlert: string;
    testShort: string;
  };
  toolbar: {
    desktopDirectSync: string;
    liveSyncConnected: string;
    connecting: string;
    reconnecting: string;
    windowSingular: string;
    windowPlural: string;
    themeLabel: string;
    languageLabel: string;
    themes: Record<AppTheme, string>;
  };
  settings: {
    buttonLabel: string;
    heading: string;
    autostartWindows: string;
    autostartWindowsHint: string;
    autostartLinux: string;
    autostartLinuxHint: string;
    autostartError: string;
    discordLabel: string;
    discordTitle: string;
  };
  windowControls: {
    minimize: string;
    maximize: string;
    restore: string;
    close: string;
  };
  tray: {
    openApp: string;
    quitApp: string;
    noticeTitle: string;
    noticeBody: string;
  };
  updater: {
    check: string;
    checking: string;
    available: (version: string) => string;
    download: (version: string) => string;
    downloading: (percent: number) => string;
    installing: string;
    upToDate: string;
    error: string;
    currentVersion: (version: string) => string;
  };
  hud: {
    title: string;
    twitchDisconnected: string;
    connectingTo: (channel: string) => string;
    unreadCount: (count: number) => string;
    allCaughtUp: string;
    pinnedOnTop: string;
    alwaysOnTop: string;
    markAllRead: string;
    enableAudio: string;
    testAlert: string;
    backToConsole: string;
    listeningTo: (channel: string) => string;
    waitingForConnection: string;
    waitingHint: string;
  };
  twitch: {
    heading: string;
    listeningTo: (channel: string) => string;
    connectingTo: (channel: string) => string;
    connectionError: string;
    notConnected: string;
    subtitle: string;
    channelInputLabel: string;
    channelPlaceholder: string;
    connectingBtn: string;
    switchChannelBtn: string;
    connectBtn: string;
    disconnectBtn: string;
    emptyChannelError: string;
    invalidChannelError: string;
    connectFailedError: string;
  };
  youtube: {
    heading: string;
    listeningTo: (channel: string) => string;
    connectingTo: (channel: string) => string;
    connectionError: string;
    notConnected: string;
    channelInputLabel: string;
    channelPlaceholder: string;
    connectingBtn: string;
    switchChannelBtn: string;
    connectBtn: string;
    disconnectBtn: string;
    emptyInputError: string;
    invalidInputError: string;
    connectFailedError: string;
    noLiveStreamError: string;
  };
  kick: {
    heading: string;
    listeningTo: (channel: string) => string;
    connectingTo: (channel: string) => string;
    connectionError: string;
    notConnected: string;
    channelInputLabel: string;
    channelPlaceholder: string;
    connectingBtn: string;
    switchChannelBtn: string;
    connectBtn: string;
    disconnectBtn: string;
    emptyInputError: string;
    invalidInputError: string;
    connectFailedError: string;
    blockedError: string;
  };
  feed: {
    heading: string;
    platformAll: string;
    platformTwitch: string;
    platformYouTube: string;
    platformKick: string;
    messageSingular: string;
    messagePlural: string;
    unreadSuffix: (count: number) => string;
    filters: Record<ChatRole | 'all', string>;
    markAllRead: string;
    clearChat: string;
    searchLabel: string;
    searchPlaceholder: string;
    loadingLabel: string;
    waitingTitle: string;
    noMatchTitle: string;
    listeningHint: string;
    waitingHint: string;
    noMatchHint: string;
    sendTestAlert: string;
    unreadBadge: string;
    priorityBadge: string;
    bitsBadge: (count: number) => string;
    markReadAria: (author: string) => string;
    markReadTitle: string;
    replayAria: (author: string) => string;
    replayTitle: string;
    deleteAria: (author: string) => string;
    deleteTitle: string;
    sortNewest: string;
    sortOldest: string;
    sortToggleAria: string;
    jumpToLatest: string;
    roles: Record<ChatRole, string>;
  };
  overlayStudio: {
    heading: string;
    subtitle: string;
    idleStage: string;
    previewTestAlert: string;
    attentionCuesHeading: string;
    showOnConsoleLabel: string;
    flashTitleLabel: string;
    desktopNotificationsLabel: string;
    notifUnsupported: string;
    notifBlocked: string;
    notifDenied: string;
    hudWindowTitle: string;
    hudWindowHint: string;
    openHudWindow: string;
    hudUrlLabel: string;
    copy: string;
    copied: string;
    open: string;
    openAria: string;
    cornerPosition: string;
    positions: Record<OverlayPosition, string>;
    repositionBtn: string;
    repositionTitle: string;
    repositionHint: string;
    repositionConfirm: string;
    repositionCancel: string;
    repositionResizeScaleAria: string;
    repositionResizeWidthAria: string;
    repositionSampleAuthor: string;
    customPositionActive: (x: number, y: number) => string;
    cardTheme: string;
    cardThemes: Record<OverlayTheme, string>;
    displayDuration: string;
    secondsOption: (sec: number) => string;
    unlimitedOption: string;
    clearScreenAlerts: string;
    obsAlertsHeading: string;
    obsAlertsHint: string;
    obsAlertsUrlLabel: string;
    obsAlertsNote: string;
    obsOpenPreview: string;
    maxStackedAlerts: string;
    alertOption: (count: number) => string;
    showTwitchBadge: string;
    showTimestamp: string;
  };
  soundStudio: {
    heading: string;
    subtitle: string;
    soundActive: string;
    muted: string;
    audioWaitingHint: string;
    enableAudio: string;
    masterVolume: string;
    standardSound: string;
    prioritySound: string;
    studioPresetsGroup: string;
    customSoundsGroup: string;
    studioPresetsTitle: string;
    previewPresetAria: (name: string) => string;
    customSoundFiles: string;
    customSoundHint: string;
    uploadSound: string;
    invalidAudioType: string;
    fileTooLarge: string;
    readAudioError: string;
    previewCustomAria: (name: string) => string;
    deleteCustomAria: (name: string) => string;
    alertCooldown: string;
    noCooldown: string;
    cooldownSecond: (sec: number) => string;
    keywordFilter: string;
    keywordPlaceholder: string;
    onlyPriorityLabel: string;
  };
  alerts: {
    defaultTitle: string;
    flashTitle: (count: number) => string;
    alertPlayed: (author: string) => string;
    visualOnlyBlocked: string;
    alertShown: (author: string) => string;
    desktopTitle: (author: string) => string;
    testAuthor: string;
    testMessage: string;
  };
}

const EN_TRANSLATIONS: AppTranslations = {
  nav: {
    console: 'Console',
    alertHud: 'Alert HUD',
    sendTestAlert: 'Send Test Alert',
    testShort: 'Test',
  },
  toolbar: {
    desktopDirectSync: 'Desktop Direct Sync',
    liveSyncConnected: 'Live Sync Connected',
    connecting: 'Connecting...',
    reconnecting: 'Reconnecting...',
    windowSingular: 'window',
    windowPlural: 'windows',
    themeLabel: 'Theme',
    languageLabel: 'Language',
    themes: {
      'dark-green': 'Dark Green',
      'dark-purple': 'Dark Purple',
      'dark-blue': 'Dark Blue',
      'dark-red': 'Dark Red',
    },
  },
  settings: {
    buttonLabel: 'Settings',
    heading: 'App Settings',
    autostartWindows: 'Start with Windows',
    autostartWindowsHint: 'Launch NotifyChat automatically when you sign in',
    autostartLinux: 'Start on login',
    autostartLinuxHint: 'Launch NotifyChat automatically when your session starts',
    autostartError: 'Could not update startup setting.',
    discordLabel: 'Discord',
    discordTitle: 'Join NotifyChat Discord',
  },
  windowControls: {
    minimize: 'Minimize window',
    maximize: 'Maximize window',
    restore: 'Restore window',
    close: 'Close window',
  },
  tray: {
    openApp: 'Open NotifyChat',
    quitApp: 'Quit NotifyChat',
    noticeTitle: 'NotifyChat moved to tray',
    noticeBody:
      'Chat alerts stay active in the background. Click the tray icon to reopen.',
  },
  updater: {
    check: 'Check for updates',
    checking: 'Checking...',
    available: (version) => `Update to v${version}`,
    download: (version) => `Download v${version}`,
    downloading: (percent) => `Downloading... ${percent}%`,
    installing: 'Installing update...',
    upToDate: 'Up to date',
    error: 'Update check failed',
    currentVersion: (version) => `Version ${version}`,
  },
  hud: {
    title: 'NotifyChat Alert HUD',
    twitchDisconnected: 'Twitch disconnected',
    connectingTo: (channel) => `Connecting to #${channel}...`,
    unreadCount: (count) => `${count} unread`,
    allCaughtUp: 'All caught up',
    pinnedOnTop: 'Pinned On Top',
    alwaysOnTop: 'Always On Top',
    markAllRead: 'Mark All Read',
    enableAudio: 'Enable Audio',
    testAlert: 'Test Alert',
    backToConsole: 'Back to Console',
    listeningTo: (channel) => `Listening to #${channel}`,
    waitingForConnection: 'Waiting for Twitch connection',
    waitingHint:
      'Keep this window open on a second monitor. New Twitch messages pop up here with your custom sound alert.',
  },
  twitch: {
    heading: 'Twitch Channel Connection',
    listeningTo: (channel) => `Listening to #${channel}`,
    connectingTo: (channel) => `Connecting to #${channel}...`,
    connectionError: 'Connection error',
    notConnected: 'Not connected',
    subtitle:
      'Connect your Twitch channel to hear custom sound alerts and see incoming chat popups on your screen.',
    channelInputLabel: 'Twitch channel name',
    channelPlaceholder: 'shroud or twitch.tv/name',
    connectingBtn: 'Connecting...',
    switchChannelBtn: 'Switch Channel',
    connectBtn: 'Connect Twitch',
    disconnectBtn: 'Disconnect',
    emptyChannelError: 'Enter a Twitch channel name.',
    invalidChannelError:
      'Channel name can only contain letters, numbers, and underscores (max 25).',
    connectFailedError: 'Could not connect to Twitch channel.',
  },
  youtube: {
    heading: 'YouTube Live Chat',
    listeningTo: (channel) => `Listening to ${channel}`,
    connectingTo: (channel) => `Connecting to ${channel}...`,
    connectionError: 'Connection error',
    notConnected: 'Not connected',
    channelInputLabel: 'YouTube channel URL or @handle',
    channelPlaceholder: '@handle or live URL',
    connectingBtn: 'Connecting...',
    switchChannelBtn: 'Switch',
    connectBtn: 'Connect Youtube',
    disconnectBtn: 'Disconnect',
    emptyInputError: 'Enter a YouTube channel URL, @handle, or live link.',
    invalidInputError: 'Use a valid YouTube @handle, channel URL, or live link.',
    connectFailedError: 'Could not connect to YouTube live chat.',
    noLiveStreamError: 'No active live stream chat found for this channel.',
  },
  kick: {
    heading: 'Kick Live Chat',
    listeningTo: (channel) => `Listening to ${channel}`,
    connectingTo: (channel) => `Connecting to ${channel}...`,
    connectionError: 'Connection error',
    notConnected: 'Not connected',
    channelInputLabel: 'Kick channel name, URL, or chatroom ID',
    channelPlaceholder: 'channel, URL, or room ID',
    connectingBtn: 'Connecting...',
    switchChannelBtn: 'Switch',
    connectBtn: 'Connect Kick',
    disconnectBtn: 'Disconnect',
    emptyInputError: 'Enter a Kick channel name, URL, or chatroom ID.',
    invalidInputError: 'Enter a valid Kick channel name, URL, or numeric chatroom ID.',
    connectFailedError: 'Could not connect to Kick live chat.',
    blockedError: 'Kick blocked channel lookup. Try pasting the numeric chatroom ID instead.',
  },
  feed: {
    heading: 'Incoming Chat',
    platformAll: 'All',
    platformTwitch: 'Twitch',
    platformYouTube: 'YouTube',
    platformKick: 'Kick',
    messageSingular: 'message',
    messagePlural: 'messages',
    unreadSuffix: (count) => `· ${count} unread`,
    filters: {
      all: 'All',
      viewer: 'Viewers',
      subscriber: 'Subscribers',
      moderator: 'Moderators',
      streamer: 'Streamer',
    },
    markAllRead: 'Mark All Read',
    clearChat: 'Clear Chat',
    searchLabel: 'Filter chat messages',
    searchPlaceholder: 'Filter by username or message...',
    loadingLabel: 'Loading chat messages',
    waitingTitle: 'Waiting for chat connection',
    noMatchTitle: 'No messages match this filter',
    listeningHint:
      'New messages from Twitch, YouTube, and Kick will appear here, play your sound alert, and pop up on your screen.',
    waitingHint:
      'Connect Twitch, YouTube, or Kick above. Every incoming message will alert you with your custom sound and screen popup.',
    noMatchHint: 'Try clearing the search query or switching filters back to All.',
    sendTestAlert: 'Send Test Alert',
    unreadBadge: 'Unread',
    priorityBadge: 'Priority',
    bitsBadge: (count) => `${count.toLocaleString('en-US')} bits`,
    markReadAria: (author) => `Mark message from ${author} as read`,
    markReadTitle: 'Mark as read',
    replayAria: (author) => `Replay alert for ${author}`,
    replayTitle: 'Replay Alert Sound & Popup',
    deleteAria: (author) => `Delete message from ${author}`,
    deleteTitle: 'Delete message',
    sortNewest: 'Newest',
    sortOldest: 'Oldest',
    sortToggleAria: 'Toggle message order between newest and oldest',
    jumpToLatest: 'Latest messages',
    roles: {
      viewer: 'Viewer',
      subscriber: 'Subscriber',
      moderator: 'Moderator',
      streamer: 'Streamer',
    },
  },
  overlayStudio: {
    heading: 'Streamer Screen Alerts',
    subtitle:
      'Visual popups just for you—on this screen or a dedicated second-monitor Alert HUD.',
    idleStage: 'Monitor idle — incoming Twitch messages pop up here',
    previewTestAlert: 'Preview Test Alert',
    attentionCuesHeading: 'Streamer Attention Cues',
    showOnConsoleLabel: 'Show floating alert popups on screen (including over games)',
    flashTitleLabel: 'Flash window title when Twitch messages are unread',
    desktopNotificationsLabel: 'Show OS desktop notification popups while gaming',
    notifUnsupported: 'Desktop notifications are not supported in this browser.',
    notifBlocked: 'Notifications are blocked in your browser site settings.',
    notifDenied: 'Permission was not granted for desktop popups.',
    hudWindowTitle: 'Second-Monitor Alert HUD Window',
    hudWindowHint: 'Runs locally inside the desktop app—no external URL or server needed.',
    openHudWindow: 'Open HUD Window',
    hudUrlLabel: 'Second-Monitor Alert HUD URL',
    copy: 'Copy',
    copied: 'Copied',
    open: 'Open',
    openAria: 'Open Alert HUD view',
    cornerPosition: 'Alert Corner Position',
    positions: {
      'top-left': 'Top Left',
      'top-right': 'Top Right',
      'bottom-left': 'Bottom Left',
      'bottom-right': 'Bottom Right',
      custom: 'Custom',
    },
    repositionBtn: 'Reposition',
    repositionTitle: 'Reposition Alert',
    repositionHint: 'Drag this notification to the exact spot where you want alerts to appear.',
    repositionConfirm: 'Confirm position',
    repositionCancel: 'Cancel repositioning',
    repositionResizeScaleAria: 'Drag to resize notification scale',
    repositionResizeWidthAria: 'Drag to resize notification width',
    repositionSampleAuthor: 'Alert Position',
    customPositionActive: (x, y) => `Custom (${Math.round(x)}%, ${Math.round(y)}%)`,
    cardTheme: 'Card Theme',
    cardThemes: {
      'studio-dark': 'App Theme',
      'frosted-glass': 'Soft Glass',
      'high-contrast': 'High Contrast',
    },
    displayDuration: 'Display Duration',
    secondsOption: (sec) => `${sec} seconds`,
    unlimitedOption: 'Unlimited',
    clearScreenAlerts: 'Clear screen alerts',
    obsAlertsHeading: 'OBS Notification Overlay',
    obsAlertsHint:
      'Add as a Browser Source (1920 × 1080) to show temporary alert popups on your stream—separate from the chat HUD.',
    obsAlertsUrlLabel: 'OBS Browser Source URL',
    obsAlertsNote: 'Transparent background · Momentary popups only',
    obsOpenPreview: 'Open OBS alert overlay preview',
    maxStackedAlerts: 'Max Stacked Alerts',
    alertOption: (count) => (count === 1 ? '1 alert' : `${count} alerts`),
    showTwitchBadge: 'Show Twitch badge',
    showTimestamp: 'Show timestamp',
  },
  soundStudio: {
    heading: 'Sound Alert Studio',
    subtitle: 'Choose a built-in chime or upload your own custom audio alert.',
    soundActive: 'Sound Active',
    muted: 'Muted',
    audioWaitingHint: 'Audio waits for one click before playing automatic alerts.',
    enableAudio: 'Enable Audio',
    masterVolume: 'Master Alert Volume',
    standardSound: 'Standard Message Sound',
    prioritySound: 'Priority Alert Sound',
    studioPresetsGroup: 'Studio Presets',
    customSoundsGroup: 'Custom Sounds',
    studioPresetsTitle: 'Studio Presets',
    previewPresetAria: (name) => `Preview ${name}`,
    customSoundFiles: 'Custom Sound Files',
    customSoundHint: 'MP3, WAV, or OGG up to 1.5 MB',
    uploadSound: 'Upload Sound',
    invalidAudioType: 'Please select an audio file (.mp3, .wav, .ogg, .m4a).',
    fileTooLarge: 'Audio file must be 1.5 MB or smaller.',
    readAudioError: 'Could not read audio file data.',
    previewCustomAria: (name) => `Preview custom sound ${name}`,
    deleteCustomAria: (name) => `Delete custom sound ${name}`,
    alertCooldown: 'Alert Cooldown',
    noCooldown: 'No cooldown (0s)',
    cooldownSecond: (sec) => (sec === 1 ? '1 second' : `${sec} seconds`),
    keywordFilter: 'Keyword Filter (optional)',
    keywordPlaceholder: 'e.g. question, mod',
    onlyPriorityLabel: 'Only trigger sound & overlay for Priority messages',
  },
  alerts: {
    defaultTitle: 'NotifyChat — Streamer Chat Alert Monitor & Sound Cues',
    flashTitle: (count) => `(${count}) New Twitch Chat! — NotifyChat`,
    alertPlayed: (author) => `Alert played for ${author}`,
    visualOnlyBlocked: 'Visual alert shown (click Enable Audio for sound)',
    alertShown: (author) => `Alert shown for ${author}`,
    desktopTitle: (author) => `Twitch chat: ${author}`,
    testAuthor: 'Twitch Test Alert',
    testMessage: 'Sample Twitch chat alert — custom sound and screen popup active.',
  },
};

const PT_TRANSLATIONS: AppTranslations = {
  nav: {
    console: 'Console',
    alertHud: 'HUD de Alertas',
    sendTestAlert: 'Testar Alerta',
    testShort: 'Testar',
  },
  toolbar: {
    desktopDirectSync: 'Sincronização Direta Desktop',
    liveSyncConnected: 'Sincronização Ativa',
    connecting: 'Conectando...',
    reconnecting: 'Reconectando...',
    windowSingular: 'janela ativa',
    windowPlural: 'janelas ativas',
    themeLabel: 'Tema',
    languageLabel: 'Idioma',
    themes: {
      'dark-green': 'Verde Escuro',
      'dark-purple': 'Roxo Escuro',
      'dark-blue': 'Azul Escuro',
      'dark-red': 'Vermelho Escuro',
    },
  },
  settings: {
    buttonLabel: 'Configurações',
    heading: 'Configurações',
    autostartWindows: 'Iniciar com o Windows',
    autostartWindowsHint: 'Abrir o NotifyChat automaticamente ao ligar o PC',
    autostartLinux: 'Iniciar com o sistema',
    autostartLinuxHint: 'Abrir o NotifyChat automaticamente ao iniciar a sessão',
    autostartError: 'Não foi possível alterar a inicialização automática.',
    discordLabel: 'Discord',
    discordTitle: 'Entrar no Discord do NotifyChat',
  },
  windowControls: {
    minimize: 'Minimizar janela',
    maximize: 'Maximizar janela',
    restore: 'Restaurar janela',
    close: 'Fechar janela',
  },
  tray: {
    openApp: 'Abrir NotifyChat',
    quitApp: 'Sair do NotifyChat',
    noticeTitle: 'NotifyChat foi para a bandeja',
    noticeBody:
      'Os alertas continuam ativos em segundo plano. Clique no ícone da bandeja para reabrir.',
  },
  updater: {
    check: 'Buscar atualização',
    checking: 'Verificando...',
    available: (version) => `Atualizar v${version}`,
    download: (version) => `Baixar v${version}`,
    downloading: (percent) => `Baixando ${percent}%`,
    installing: 'Instalando...',
    upToDate: 'Atualizado',
    error: 'Falha ao atualizar',
    currentVersion: (version) => `v${version}`,
  },
  hud: {
    title: 'NotifyChat HUD de Alertas',
    twitchDisconnected: 'Twitch desconectado',
    connectingTo: (channel) => `Conectando a #${channel}...`,
    unreadCount: (count) => (count === 1 ? '1 não lida' : `${count} não lidas`),
    allCaughtUp: 'Tudo lido',
    pinnedOnTop: 'Fixado',
    alwaysOnTop: 'Fixar Topo',
    markAllRead: 'Marcar Lidas',
    enableAudio: 'Ativar Áudio',
    testAlert: 'Testar',
    backToConsole: 'Voltar',
    listeningTo: (channel) => `Ouvindo #${channel}`,
    waitingForConnection: 'Aguardando conexão com a Twitch',
    waitingHint:
      'Deixe esta janela aberta em um segundo monitor. Novas mensagens da Twitch aparecerão aqui com seu alerta sonoro personalizado.',
  },
  twitch: {
    heading: 'Conexão com Canal da Twitch',
    listeningTo: (channel) => `Ouvindo #${channel}`,
    connectingTo: (channel) => `Conectando a #${channel}...`,
    connectionError: 'Erro na conexão',
    notConnected: 'Desconectado',
    subtitle:
      'Conecte seu canal da Twitch para ouvir alertas sonoros personalizados e ver popups na sua tela.',
    channelInputLabel: 'Nome do canal da Twitch',
    channelPlaceholder: 'shroud ou twitch.tv/nome',
    connectingBtn: 'Conectando...',
    switchChannelBtn: 'Trocar Canal',
    connectBtn: 'Conectar Twitch',
    disconnectBtn: 'Desconectar',
    emptyChannelError: 'Digite o nome do canal da Twitch.',
    invalidChannelError:
      'O nome do canal pode conter apenas letras, números e underline (máx. 25).',
    connectFailedError: 'Não foi possível conectar ao canal da Twitch.',
  },
  youtube: {
    heading: 'Chat ao Vivo do YouTube',
    listeningTo: (channel) => `Ouvindo ${channel}`,
    connectingTo: (channel) => `Conectando a ${channel}...`,
    connectionError: 'Erro na conexão',
    notConnected: 'Desconectado',
    channelInputLabel: 'URL ou @handle do canal do YouTube',
    channelPlaceholder: '@handle ou link da live',
    connectingBtn: 'Conectando...',
    switchChannelBtn: 'Trocar',
    connectBtn: 'Conectar Youtube',
    disconnectBtn: 'Desconectar',
    emptyInputError: 'Digite a URL do canal, @handle ou link da live do YouTube.',
    invalidInputError: 'Use um @handle, URL de canal ou link de live válido do YouTube.',
    connectFailedError: 'Não foi possível conectar ao chat ao vivo do YouTube.',
    noLiveStreamError: 'Nenhuma live com chat ativo encontrada nesse canal.',
  },
  kick: {
    heading: 'Chat ao Vivo da Kick',
    listeningTo: (channel) => `Ouvindo ${channel}`,
    connectingTo: (channel) => `Conectando a ${channel}...`,
    connectionError: 'Erro na conexão',
    notConnected: 'Desconectado',
    channelInputLabel: 'Nome, URL ou ID da sala da Kick',
    channelPlaceholder: 'canal, URL ou ID da sala',
    connectingBtn: 'Conectando...',
    switchChannelBtn: 'Trocar',
    connectBtn: 'Conectar Kick',
    disconnectBtn: 'Desconectar',
    emptyInputError: 'Digite o nome, URL ou ID da sala da Kick.',
    invalidInputError: 'Use um nome de canal, URL ou ID numérico válido da Kick.',
    connectFailedError: 'Não foi possível conectar ao chat ao vivo da Kick.',
    blockedError: 'A Kick bloqueou a consulta do canal. Tente colar o ID numérico da sala.',
  },
  feed: {
    heading: 'Chat ao Vivo',
    platformAll: 'Todos',
    platformTwitch: 'Twitch',
    platformYouTube: 'YouTube',
    platformKick: 'Kick',
    messageSingular: 'mensagem',
    messagePlural: 'mensagens',
    unreadSuffix: (count) =>
      count === 1 ? '· 1 não lida' : `· ${count} não lidas`,
    filters: {
      all: 'Todos',
      viewer: 'Espectadores',
      subscriber: 'Inscritos',
      moderator: 'Mods',
      streamer: 'Streamer',
    },
    markAllRead: 'Marcar Lidas',
    clearChat: 'Limpar Chat',
    searchLabel: 'Filtrar mensagens do chat',
    searchPlaceholder: 'Filtrar por usuário ou mensagem...',
    loadingLabel: 'Carregando mensagens do chat',
    waitingTitle: 'Aguardando conexão com o chat',
    noMatchTitle: 'Nenhuma mensagem encontrada para este filtro',
    listeningHint:
      'Novas mensagens da Twitch, YouTube e Kick aparecerão aqui, tocarão seu alerta sonoro e abrirão um popup na tela.',
    waitingHint:
      'Conecte a Twitch, YouTube ou Kick acima. Cada mensagem recebida avisará você com som e popup na tela.',
    noMatchHint: 'Tente limpar a busca ou voltar os filtros para Todos.',
    sendTestAlert: 'Testar Alerta',
    unreadBadge: 'Não lida',
    priorityBadge: 'Prioridade',
    bitsBadge: (count) => `${count.toLocaleString('pt-BR')} bits`,
    markReadAria: (author) => `Marcar mensagem de ${author} como lida`,
    markReadTitle: 'Marcar como lida',
    replayAria: (author) => `Repetir alerta para ${author}`,
    replayTitle: 'Repetir Som e Popup do Alerta',
    deleteAria: (author) => `Excluir mensagem de ${author}`,
    deleteTitle: 'Excluir mensagem',
    sortNewest: 'Recentes',
    sortOldest: 'Antigas',
    sortToggleAria: 'Alternar ordem das mensagens entre mais recentes e mais antigas',
    jumpToLatest: 'Ver recentes',
    roles: {
      viewer: 'Espectador',
      subscriber: 'Inscrito',
      moderator: 'Moderador',
      streamer: 'Streamer',
    },
  },
  overlayStudio: {
    heading: 'Alertas na Tela do Streamer',
    subtitle:
      'Popups visuais só para você—nesta tela ou em um HUD de Alertas no segundo monitor.',
    idleStage: 'Monitor em espera — mensagens da Twitch aparecerão aqui',
    previewTestAlert: 'Testar Alerta',
    attentionCuesHeading: 'Avisos de Atenção do Streamer',
    showOnConsoleLabel: 'Mostrar popups flutuantes na tela (inclusive sobre jogos)',
    flashTitleLabel: 'Piscar título da janela quando houver mensagens não lidas',
    desktopNotificationsLabel: 'Mostrar notificações da área de trabalho enquanto joga',
    notifUnsupported: 'Notificações da área de trabalho não são suportadas neste navegador.',
    notifBlocked: 'As notificações estão bloqueadas nas configurações do navegador.',
    notifDenied: 'Permissão negada para notificações na área de trabalho.',
    hudWindowTitle: 'Janela HUD para Segundo Monitor',
    hudWindowHint:
      'Funciona localmente no aplicativo desktop—sem depender de URL ou servidor externo.',
    openHudWindow: 'Abrir HUD',
    hudUrlLabel: 'URL do HUD para Segundo Monitor',
    copy: 'Copiar',
    copied: 'Copiado',
    open: 'Abrir',
    openAria: 'Abrir visualização do HUD de Alertas',
    cornerPosition: 'Posição na Tela',
    positions: {
      'top-left': 'Superior Esq.',
      'top-right': 'Superior Dir.',
      'bottom-left': 'Inferior Esq.',
      'bottom-right': 'Inferior Dir.',
      custom: 'Personalizada',
    },
    repositionBtn: 'Reposicionar',
    repositionTitle: 'Reposicionar Alerta',
    repositionHint: 'Arraste esta notificação até o lugar exato onde deseja exibir os alertas.',
    repositionConfirm: 'Confirmar posição',
    repositionCancel: 'Cancelar reposicionamento',
    repositionResizeScaleAria: 'Arraste para redimensionar o tamanho da notificação',
    repositionResizeWidthAria: 'Arraste para ajustar a largura da notificação',
    repositionSampleAuthor: 'Posição do Alerta',
    customPositionActive: (x, y) => `Personalizada (${Math.round(x)}%, ${Math.round(y)}%)`,
    cardTheme: 'Estilo do Cartão',
    cardThemes: {
      'studio-dark': 'Tema do App',
      'frosted-glass': 'Vidro Fosco',
      'high-contrast': 'Alto Contraste',
    },
    displayDuration: 'Duração na Tela',
    secondsOption: (sec) => `${sec} segundos`,
    unlimitedOption: 'Ilimitado',
    clearScreenAlerts: 'Limpar alertas da tela',
    obsAlertsHeading: 'Overlay de Notificações (OBS)',
    obsAlertsHint:
      'Adicione como Fonte de Navegador (1920 × 1080) para exibir os alertas momentâneos na live — separado da HUD de chat.',
    obsAlertsUrlLabel: 'URL da Fonte de Navegador (OBS)',
    obsAlertsNote: 'Fundo transparente · Apenas alertas momentâneos',
    obsOpenPreview: 'Abrir prévia da overlay de alertas para OBS',
    maxStackedAlerts: 'Máx. de Alertas',
    alertOption: (count) => (count === 1 ? '1 alerta' : `${count} alertas`),
    showTwitchBadge: 'Mostrar cargo da Twitch',
    showTimestamp: 'Mostrar horário',
  },
  soundStudio: {
    heading: 'Estúdio de Alertas Sonoros',
    subtitle: 'Escolha um toque integrado ou envie seu próprio áudio personalizado.',
    soundActive: 'Som Ativo',
    muted: 'Silenciado',
    audioWaitingHint: 'O áudio aguarda um clique antes de tocar alertas automáticos.',
    enableAudio: 'Ativar Áudio',
    masterVolume: 'Volume Geral dos Alertas',
    standardSound: 'Som de Mensagem Padrão',
    prioritySound: 'Som de Alerta Prioritário',
    studioPresetsGroup: 'Sons Integrados',
    customSoundsGroup: 'Sons Personalizados',
    studioPresetsTitle: 'Sons Integrados',
    previewPresetAria: (name) => `Testar ${name}`,
    customSoundFiles: 'Arquivos de Áudio Personalizados',
    customSoundHint: 'MP3, WAV ou OGG até 1,5 MB',
    uploadSound: 'Enviar Som',
    invalidAudioType: 'Selecione um arquivo de áudio (.mp3, .wav, .ogg, .m4a).',
    fileTooLarge: 'O arquivo de áudio deve ter no máximo 1,5 MB.',
    readAudioError: 'Não foi possível ler os dados do arquivo de áudio.',
    previewCustomAria: (name) => `Testar som personalizado ${name}`,
    deleteCustomAria: (name) => `Excluir som personalizado ${name}`,
    alertCooldown: 'Intervalo entre Alertas',
    noCooldown: 'Sem intervalo (0s)',
    cooldownSecond: (sec) => (sec === 1 ? '1 segundo' : `${sec} segundos`),
    keywordFilter: 'Filtro de Palavra-Chave (opcional)',
    keywordPlaceholder: 'ex: pergunta, mod',
    onlyPriorityLabel: 'Tocar som e mostrar popup apenas para mensagens Prioritárias',
  },
  alerts: {
    defaultTitle: 'NotifyChat — Monitor de Alertas e Sons do Chat da Twitch',
    flashTitle: (count) =>
      count === 1
        ? '(1) Nova Mensagem na Twitch! — NotifyChat'
        : `(${count}) Novas Mensagens na Twitch! — NotifyChat`,
    alertPlayed: (author) => `Alerta tocado para ${author}`,
    visualOnlyBlocked: 'Alerta visual exibido (clique em Ativar Áudio para som)',
    alertShown: (author) => `Alerta exibido para ${author}`,
    desktopTitle: (author) => `Chat da Twitch: ${author}`,
    testAuthor: 'Alerta de Teste Twitch',
    testMessage: 'Alerta de exemplo da Twitch — som personalizado e popup ativos.',
  },
};

export function getTranslations(language: AppLanguage): AppTranslations {
  return language === 'pt' ? PT_TRANSLATIONS : EN_TRANSLATIONS;
}
