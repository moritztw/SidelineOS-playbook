import type { UnterstuetzteSprache } from '@sidelineos/plugin-sdk';

export type PlaybookTextKey =
  | 'tabPlaybooks'
  | 'tabEditor'
  | 'tabFormations'
  | 'newPlaybook'
  | 'newPlay'
  | 'importJson'
  | 'importPlayMd'
  | 'exportJson'
  | 'downloadPlayMd'
  | 'printPlaybook'
  | 'printPlay'
  | 'searchPlaceholder'
  | 'allUnits'
  | 'offense'
  | 'defense'
  | 'specialTeams'
  | 'hashLeft'
  | 'hashMiddle'
  | 'hashRight'
  | 'ballHash'
  | 'mirrorPlay'
  | 'flipVertical'
  | 'losPosition'
  | 'panFieldMode'
  | 'fieldSpanLabel'
  | 'resetView'
  | 'mirrorCopy'
  | 'savePlay'
  | 'saved'
  | 'saving'
  | 'deletePlay'
  | 'saveAsFormation'
  | 'opposingFormation'
  | 'none'
  | 'routeTools'
  | 'sidebarTools'
  | 'sidebarPlayerRoute'
  | 'sidebarGraphics'
  | 'sidebarAssignments'
  | 'sidebarText'
  | 'sidebarDetails'
  | 'generalToolsTitle'
  | 'sportToolsTitle'
  | 'toolArrow'
  | 'toolLine'
  | 'toolTLine'
  | 'toolText'
  | 'toolBadge'
  | 'toolRect'
  | 'toolTriangle'
  | 'toolEllipse'
  | 'strokeSolid'
  | 'strokeDashed'
  | 'strokeWavy'
  | 'shapeFill'
  | 'shapeHeightLabel'
  | 'badgeNumberLabel'
  | 'drawGeneralPathHint'
  | 'drawGeneralPoints'
  | 'placeGeneralItemHint'
  | 'jointSelectedHint'
  | 'jointBranchingHint'
  | 'jointInsertHint'
  | 'removeJoint'
  | 'deleteHotkeyHint'
  | 'addTextModule'
  | 'textModulesEmpty'
  | 'blockTitleLabel'
  | 'blockKindFootballMeta'
  | 'blockKindAssignments'
  | 'blockKindRichtext'
  | 'blockKindTable'
  | 'blockKindChecklist'
  | 'blockKindMeta'
  | 'blockRichtextPlaceholder'
  | 'checklistItemPlaceholder'
  | 'metaKeyPlaceholder'
  | 'metaValuePlaceholder'
  | 'addRow'
  | 'removeRow'
  | 'addColumn'
  | 'removeColumn'
  | 'addChecklistItem'
  | 'addMetaField'
  | 'moveBlockUp'
  | 'moveBlockDown'
  | 'deleteBlock'
  | 'selectedPlayerLabel'
  | 'routeChoiceTitle'
  | 'undo'
  | 'redo'
  | 'moreActions'
  | 'drawModeRoute'
  | 'drawModeBlock'
  | 'drawModeMotion'
  | 'drawModeDefensePath'
  | 'drawModeZone'
  | 'drawModeMan'
  | 'startDrawingRoute'
  | 'startDrawingZone'
  | 'startDrawingMan'
  | 'startDrawingBlock'
  | 'startDrawingMotion'
  | 'finishDrawing'
  | 'clearRoute'
  | 'strokeWidthLabel'
  | 'resetStrokeWidth'
  | 'blockDirectionLabel'
  | 'dirAuto'
  | 'dirLeft'
  | 'dirRight'
  | 'routeDepthLabel'
  | 'routeDepthReset'
  | 'preSnapMotionTitle'
  | 'chainedRouteHint'
  | 'clearMotionOnly'
  | 'clearPostSnapOnly'
  | 'addDummy'
  | 'dummyPanelTitle'
  | 'dummyRotationLabel'
  | 'dummyRotationOff'
  | 'removeDummy'
  | 'resetOpposingFormation'
  | 'zoneSizeTitle'
  | 'zoneWidthLabel'
  | 'zoneDepthLabel'
  | 'manCoverageTitle'
  | 'manTagLabel'
  | 'fieldZoneLabel'
  | 'fieldZoneOpen'
  | 'fieldZoneRedzone'
  | 'fieldZoneGoalline'
  | 'yardLineLabel'
  | 'fullFieldOption'
  | 'drawActionButton'
  | 'viewShiftLabel'
  | 'assignments'
  | 'coachingNotes'
  | 'tagsLabel'
  | 'readOnlyHint'
  | 'archivedReadOnlyBadge'
  | 'lockedReadOnlyBadge'
  | 'guestReadOnlyBadge'
  | 'seasonLabel'
  | 'allSeasons'
  | 'storageSynced'
  | 'storageLocalOnly'
  | 'noPlaybooksTitle'
  | 'noPlaybooksHint'
  | 'noPlaysTitle'
  | 'noPlaysHint'
  | 'noPlaySelected'
  | 'noPlaySelectedHint'
  | 'backToPlaybooks'
  | 'builtIn'
  | 'custom'
  | 'createFromFormation'
  | 'cancel'
  | 'create'
  | 'playTypeLabel'
  | 'playTypeNone'
  | 'playTypeCustom'
  | 'allPlayTypes'
  | 'allFormations'
  | 'allTags'
  | 'groupByLabel'
  | 'groupByNone'
  | 'groupByFormation'
  | 'groupByPlayType'
  | 'confirmDelete'
  | 'playersUnitCount'
  | 'newFormation'
  | 'newFormationTitle'
  | 'editFormationTitle'
  | 'duplicateFormationTitle'
  | 'editFormation'
  | 'duplicateFormation'
  | 'loadTemplateLabel'
  | 'addPlayer'
  | 'workspacePersonal'
  | 'workspaceTeam'
  | 'cloneToWorkspace'
  | 'cloneTitle'
  | 'cloneTargetLabel'
  | 'cloneNewNameLabel'
  | 'cloneSeasonLabel'
  | 'cloneAction'
  | 'cloneSuccess'
  | 'visibilityLabel'
  | 'visibilityPrivate'
  | 'visibilityPublicProfile'
  | 'visibilitySharedUsers'
  | 'sharedWithPlaceholder'
  | 'saveVisibility'
  | 'profileTabTitle'
  | 'profileTabEmpty'
  | 'profileTabPublicBadge'
  | 'profileTabSharedBadge'
  | 'printAndExport'
  | 'exportStyleLabel'
  | 'exportStyleHint'
  | 'exportStyleField'
  | 'exportStylePrint'
  | 'exportBuiltinSection'
  | 'exportBrowserPrint'
  | 'exportBrowserPrintHint'
  | 'exportSvg'
  | 'exportSvgZip'
  | 'exportSvgHint'
  | 'exportPng'
  | 'exportPngZip'
  | 'exportPngHint'
  | 'exportPlayMd'
  | 'exportPlayMdHint'
  | 'exportPdfmeSection'
  | 'exportPdfmeLoading'
  | 'exportPdfmeEmpty'
  | 'exportPdfmeTemplateLabel'
  | 'exportPdfmeDirect'
  | 'exportPdfmeHandoff'
  | 'exportPluginsSection'
  | 'exportDone'
  | 'githubButton'
  | 'githubLoadFormations'
  | 'githubModalTitle'
  | 'githubTabPublic'
  | 'githubTabSync'
  | 'githubRepoLabel'
  | 'githubBasePathLabel'
  | 'githubLoadRepo'
  | 'githubTargetPlaybook'
  | 'githubImportSelected'
  | 'githubImportDone'
  | 'githubPublicLoadError'
  | 'githubSyncConfigTitle'
  | 'githubTokenLabel'
  | 'githubDisconnect'
  | 'githubConfigSaved'
  | 'githubConfigRemoved'
  | 'githubSyncStatusTitle'
  | 'githubCheckStatus'
  | 'githubPushNow'
  | 'githubPullNow'
  | 'transferMenuLabel'
  | 'transferSectionExport'
  | 'transferSectionImport'
  | 'transferSectionShare'
  | 'transferSectionGitHub'
  | 'transferExportPlay'
  | 'transferExportBook'
  | 'transferImportBookJson'
  | 'transferImportPlayMd'
  | 'transferCloneBook'
  | 'transferShareVisibility'
  | 'transferGitHubPublic'
  | 'transferGitHubSync'
  | 'transferReasonEditorOnly'
  | 'transferReasonSelectBook'
  | 'transferReasonReadOnly'
  | 'transferReasonNoTargetWorkspace'
  | 'transferReasonPersonalOnly'
  | 'bookTypeLabel'
  | 'sportLabel'
  | 'surfaceLabel'
  | 'newBookTitle'
  | 'newBoard'
  | 'packSwitcherTitle'
  | 'drillEquipmentTitle'
  | 'placeEquipmentHint'
  | 'equipmentScale'
  | 'equipmentRotation'
  | 'equipmentLabelPlaceholder'
  | 'addBoardPlayer'
  | 'addBoardOpponent'
  | 'soccerFormationsTitle'
  | 'soccerActionsTitle'
  | 'soccerActionRun'
  | 'soccerActionPass'
  | 'soccerActionDribble'
  | 'soccerActionPress'
  | 'removePlayer'
  | 'presentButton'
  | 'presentTitle'
  | 'presentPrev'
  | 'presentNext'
  | 'presentToggleText'
  | 'presentToggleFullscreen'
  | 'presentExitFullscreen'
  | 'presentClose'
  | 'presentHotkeysHint'
  | 'presentNoTextModules'
  | 'slotTitle'
  | 'slotAttachButton'
  | 'slotEmpty'
  | 'slotLoading'
  | 'slotDeletedBadge'
  | 'slotDeletedHint'
  | 'slotRemoveAttachment'
  | 'slotOpenItem'
  | 'slotPickerTitle'
  | 'slotPickerBooks'
  | 'slotPickerBoards'
  | 'slotPickerNotePlaceholder'
  | 'slotPickerConfirm'
  | 'slotPickerEmpty'
  | 'slotBookBadge'
  | 'slotBoardBadge'
  | 'slotSearchPlaceholder';

export const PLAYBOOK_WOERTERBUCH: Record<UnterstuetzteSprache, Record<PlaybookTextKey, string>> = {
  de: {
    tabPlaybooks: 'Playbooks',
    tabEditor: 'Play-Editor',
    tabFormations: 'Formationen',
    newPlaybook: 'Neues Playbook',
    newPlay: 'Neues Play',
    importJson: 'Playbook-JSON importieren',
    importPlayMd: '.play.md importieren',
    exportJson: 'JSON exportieren',
    downloadPlayMd: '.play.md',
    printPlaybook: 'Playbook drucken',
    printPlay: 'Drucken',
    searchPlaceholder: 'Plays, Formationen oder Tags suchen…',
    allUnits: 'Alle Units',
    offense: 'Offense',
    defense: 'Defense',
    specialTeams: 'Special Teams',
    hashLeft: 'Links',
    hashMiddle: 'Mitte',
    hashRight: 'Rechts',
    ballHash: 'Ball-Hash',
    mirrorPlay: 'Spiegeln (L/R)',
    flipVertical: 'An LOS spiegeln',
    losPosition: 'LOS',
    panFieldMode: 'Spielfeld per Ziehen verschieben (Pan-Modus)',
    fieldSpanLabel: 'Sichtbare Feld-Tiefe (Yards)',
    resetView: 'Zentrieren',
    mirrorCopy: 'Gespiegelte Kopie',
    savePlay: 'Speichern',
    saved: 'Gespeichert',
    saving: 'Speichert…',
    deletePlay: 'Löschen',
    saveAsFormation: 'Als Formation speichern',
    opposingFormation: 'Gegner-Formation',
    none: 'Keine',
    routeTools: 'Zeichenwerkzeuge',
    sidebarTools: 'Werkzeuge',
    sidebarPlayerRoute: 'Spieler & Route',
    sidebarGraphics: 'Grafik',
    sidebarAssignments: 'Aufgaben',
    sidebarText: 'Text',
    sidebarDetails: 'Details',
    generalToolsTitle: 'Allgemeine Werkzeuge',
    sportToolsTitle: 'Football-Werkzeuge',
    toolArrow: 'Pfeil',
    toolLine: 'Linie',
    toolTLine: 'T-Linie',
    toolText: 'Text',
    toolBadge: 'Nr.',
    toolRect: 'Rechteck',
    toolTriangle: 'Dreieck',
    toolEllipse: 'Ellipse',
    strokeSolid: 'Normal',
    strokeDashed: 'Gestrichelt',
    strokeWavy: 'Gewellt',
    shapeFill: 'Füllung',
    shapeHeightLabel: 'Höhe',
    badgeNumberLabel: 'Nummer',
    drawGeneralPathHint: 'Klicke Punkte auf dem Feld',
    drawGeneralPoints: 'Punkte',
    placeGeneralItemHint: 'Klicke auf das Feld zum Platzieren',
    jointSelectedHint: 'Gelenk gewählt — Pfeil, Linie, T-Linie oder Zeichnen startet Abzweigung',
    jointBranchingHint: 'Abzweigung ab Gelenk aktiv — Zielpunkte auf dem Feld klicken',
    jointInsertHint: 'Doppelklick auf Linie fügt Gelenk an dieser Stelle ein',
    removeJoint: 'Gelenk entfernen',
    deleteHotkeyHint: 'Entf',
    addTextModule: 'Textmodul hinzufügen',
    textModulesEmpty: 'Keine Textmodule vorhanden.',
    blockTitleLabel: 'Modultitel',
    blockKindFootballMeta: 'Football-Details',
    blockKindAssignments: 'Assignments',
    blockKindRichtext: 'Freitext',
    blockKindTable: 'Tabelle',
    blockKindChecklist: 'Checkliste',
    blockKindMeta: 'Steckbrief',
    blockRichtextPlaceholder: 'Coaching-Punkte, Progression, Variationen…',
    checklistItemPlaceholder: 'Punkt / Material…',
    metaKeyPlaceholder: 'Feld',
    metaValuePlaceholder: 'Wert',
    addRow: 'Zeile',
    removeRow: 'Zeile entfernen',
    addColumn: 'Spalte',
    removeColumn: '− Spalte',
    addChecklistItem: 'Punkt',
    addMetaField: 'Feld',
    moveBlockUp: 'Nach oben',
    moveBlockDown: 'Nach unten',
    deleteBlock: 'Entfernen',
    selectedPlayerLabel: 'Ausgewählt',
    routeChoiceTitle: 'Route-Wahl',
    undo: 'Rückgängig',
    redo: 'Wiederholen',
    moreActions: 'Weitere Aktionen',
    drawModeRoute: 'Route (Pfeil)',
    drawModeBlock: 'Block (T-Balken)',
    drawModeMotion: 'Motion (Pre-Snap)',
    drawModeDefensePath: 'Blitz / Pfad',
    drawModeZone: 'Zone',
    drawModeMan: 'Man-to-Man',
    startDrawingRoute: 'Laufweg / Route zeichnen',
    startDrawingZone: 'Zone auf Feld setzen',
    startDrawingMan: 'Man-Ziel auf Feld wählen',
    startDrawingBlock: 'Block-Linie zeichnen',
    startDrawingMotion: 'Pre-Snap Motion zeichnen',
    finishDrawing: 'Zeichnen beenden',
    clearRoute: 'Aktion entfernen',
    strokeWidthLabel: 'Linienstärke',
    resetStrokeWidth: 'Standard',
    blockDirectionLabel: 'Block-Richtung',
    dirAuto: 'Auto',
    dirLeft: 'Links',
    dirRight: 'Rechts',
    routeDepthLabel: 'Routen-Tiefe / Steps',
    routeDepthReset: 'Standard',
    preSnapMotionTitle: 'Pre-Snap Motion (verkettbar)',
    chainedRouteHint: 'Route startet am Endpunkt der Motion',
    clearMotionOnly: 'Motion entfernen',
    clearPostSnapOnly: 'Route/Block entfernen',
    addDummy: '+ Dummy',
    dummyPanelTitle: 'Gegner-Dummy bearbeiten',
    dummyRotationLabel: 'Ausrichtung / Blickwinkel',
    dummyRotationOff: 'Aus',
    removeDummy: 'Dummy entfernen',
    resetOpposingFormation: 'Gegner zurücksetzen',
    zoneSizeTitle: 'Zonen-Größe (oder per Handle ziehen)',
    zoneWidthLabel: 'Breite',
    zoneDepthLabel: 'Tiefe',
    manCoverageTitle: 'Man-to-Man Coverage',
    manTagLabel: 'Coverage-Tag',
    fieldZoneLabel: 'Feld',
    fieldZoneOpen: 'Offen',
    fieldZoneRedzone: 'Redzone',
    fieldZoneGoalline: 'Goalline',
    yardLineLabel: 'LOS-Linie',
    fullFieldOption: 'Gesamtfeld',
    drawActionButton: 'Zeichnen',
    viewShiftLabel: 'Ansicht',
    assignments: 'Spieler-Assignments',
    coachingNotes: 'Coaching-Notizen & Reads',
    tagsLabel: 'Tags (kommagetrennt)',
    readOnlyHint: 'Lesemodus (schreibgeschützt)',
    archivedReadOnlyBadge: 'Archiviert · Lesemodus',
    lockedReadOnlyBadge: 'Space gesperrt (Checkout aktiv) · Lesemodus',
    guestReadOnlyBadge: 'Gastzugang · Lesemodus',
    seasonLabel: 'Saison',
    allSeasons: 'Alle Saisons',
    storageSynced: 'Storage synchronisiert (.play.md)',
    storageLocalOnly: 'DB-Cache (Storage optional)',
    noPlaybooksTitle: 'Noch kein Playbook angelegt',
    noPlaybooksHint: 'Lege ein Team-Playbook für Offense, Defense oder Special Teams an oder importiere ein JSON-Paket.',
    noPlaysTitle: 'Keine Plays in diesem Playbook',
    noPlaysHint: 'Erstelle dein erstes Play aus einer Standard- oder Team-Formation oder importiere eine .play.md-Datei.',
    noPlaySelected: 'Kein Play im Editor geöffnet',
    noPlaySelectedHint: 'Wähle ein Play aus dem Playbook oder erstelle ein neues Play.',
    backToPlaybooks: 'Playbooks',
    builtIn: 'Standard',
    custom: 'Team-Vorlage',
    createFromFormation: 'Play aus Formation',
    cancel: 'Abbrechen',
    create: 'Erstellen',
    playTypeLabel: 'Play-Type',
    playTypeNone: 'Ohne Play-Type',
    playTypeCustom: 'Eigener Typ…',
    allPlayTypes: 'Alle Play-Types',
    allFormations: 'Alle Formationen',
    allTags: 'Alle Tags',
    groupByLabel: 'Gruppierung',
    groupByNone: 'Liste',
    groupByFormation: 'Formation',
    groupByPlayType: 'Play-Type',
    confirmDelete: 'Wirklich löschen?',
    playersUnitCount: 'Spieler',
    newFormation: 'Neue Formation',
    newFormationTitle: 'Neue Team-Formation anlegen',
    editFormationTitle: 'Team-Formation bearbeiten',
    duplicateFormationTitle: 'Formation als Team-Vorlage kopieren',
    editFormation: 'Bearbeiten',
    duplicateFormation: 'Kopieren & anpassen',
    loadTemplateLabel: 'Vorlage übernehmen',
    addPlayer: 'Spieler',
    workspacePersonal: 'Persönlicher Bereich',
    workspaceTeam: 'Space',
    cloneToWorkspace: 'Klonen',
    cloneTitle: 'Playbook in Workspace klonen',
    cloneTargetLabel: 'Ziel-Workspace',
    cloneNewNameLabel: 'Name im Ziel-Workspace',
    cloneSeasonLabel: 'Saison',
    cloneAction: 'Jetzt klonen',
    cloneSuccess: 'Playbook erfolgreich geklont',
    visibilityLabel: 'Profil-Freigabe',
    visibilityPrivate: 'Privat (nur ich)',
    visibilityPublicProfile: 'Öffentlich im Profil',
    visibilitySharedUsers: 'Für bestimmte Nutzer',
    sharedWithPlaceholder: 'Benutzernamen (kommagetrennt, z. B. coach.anna, qb.lukas)',
    saveVisibility: 'Freigabe speichern',
    profileTabTitle: 'Geteilte Playbooks',
    profileTabEmpty: 'Dieser Nutzer hat aktuell keine freigegebenen Playbooks.',
    profileTabPublicBadge: 'Öffentlich',
    profileTabSharedBadge: 'Geteilt',
    printAndExport: 'Drucken / Exportieren',
    exportStyleLabel: 'Diagramm-Darstellung',
    exportStyleHint: 'Gilt für SVG, PNG und pdfme-Diagrammbilder',
    exportStyleField: 'Feld (Farbig)',
    exportStylePrint: 'Druck (S&W)',
    exportBuiltinSection: 'Integrierte Formate',
    exportBrowserPrint: 'Drucken / Browser-PDF',
    exportBrowserPrintHint: 'Direkter Seiten-Ausdruck inkl. Assignments',
    exportSvg: 'Als SVG exportieren',
    exportSvgZip: 'Alle als SVG (.zip)',
    exportSvgHint: 'Verlustfreie Vektorgrafik',
    exportPng: 'Als PNG exportieren',
    exportPngZip: 'Alle als PNG (.zip)',
    exportPngHint: 'Hochauflösende Bilddatei (2×)',
    exportPlayMd: 'Als .play.md speichern',
    exportPlayMdHint: 'Kanonisches Markdown-Format (Git-kompatibel)',
    exportPdfmeSection: 'PDF-Vorlagen (pdfme)',
    exportPdfmeLoading: 'Prüfe verfügbare pdfme-Vorlagen…',
    exportPdfmeEmpty: 'Keine pdfme-Vorlage für das Modul „playbook“ freigegeben.',
    exportPdfmeTemplateLabel: 'Vorlage auswählen',
    exportPdfmeDirect: 'Direkt als PDF',
    exportPdfmeHandoff: 'In pdfme bearbeiten',
    exportPluginsSection: 'Weitere Plugins',
    exportDone: 'Export erfolgreich abgeschlossen.',
    githubButton: 'GitHub / Base-Plays',
    githubLoadFormations: 'Aus Repo laden',
    githubModalTitle: 'GitHub-Sync & Base-Plays',
    githubTabPublic: 'Base-Plays & Repos',
    githubTabSync: 'GitHub-Sync (Push/Pull)',
    githubRepoLabel: 'GitHub-Repository (owner/repo oder URL)',
    githubBasePathLabel: 'Unterordner',
    githubLoadRepo: 'Laden',
    githubTargetPlaybook: 'Ziel-Playbook (für Plays)',
    githubImportSelected: 'Auswahl importieren',
    githubImportDone: 'Import abgeschlossen',
    githubPublicLoadError: 'Repository konnte nicht geladen werden.',
    githubSyncConfigTitle: 'Repository-Verbindung (Workspace)',
    githubTokenLabel: 'Fine-Grained Personal Access Token',
    githubDisconnect: 'Verbindung trennen',
    githubConfigSaved: 'GitHub-Konfiguration gespeichert.',
    githubConfigRemoved: 'GitHub-Verbindung entfernt.',
    githubSyncStatusTitle: '3-Wege-Sync-Status',
    githubCheckStatus: 'Status prüfen',
    githubPushNow: 'Jetzt zu GitHub pushen (1 Commit)',
    githubPullNow: 'Von GitHub pullen',
    transferMenuLabel: 'Import / Export',
    transferSectionExport: 'Export & Drucken',
    transferSectionImport: 'Import',
    transferSectionShare: 'Freigabe & Übertragen',
    transferSectionGitHub: 'GitHub',
    transferExportPlay: 'Aktuelles Play drucken / exportieren',
    transferExportBook: 'Ganzes Buch drucken / exportieren',
    transferImportBookJson: 'Buch importieren (.json)',
    transferImportPlayMd: 'Einzelnes Play importieren (.play.md)',
    transferCloneBook: 'In Workspace klonen',
    transferShareVisibility: 'Sichtbarkeit & Profil-Freigabe',
    transferGitHubPublic: 'Base-Plays & Formationen laden',
    transferGitHubSync: 'Repository synchronisieren (Push / Pull)',
    transferReasonEditorOnly: 'Nur im Editor',
    transferReasonSelectBook: 'Zuerst Buch wählen',
    transferReasonReadOnly: 'Schreibschutz aktiv',
    transferReasonNoTargetWorkspace: 'Kein Ziel-Workspace',
    transferReasonPersonalOnly: 'Nur im pers. Workspace',
    bookTypeLabel: 'Buch-Typ',
    sportLabel: 'Sportart',
    surfaceLabel: 'Spielfeld',
    newBookTitle: 'Neues Buch',
    newBoard: 'Neues Board',
    packSwitcherTitle: 'Werkzeug-Pack',
    drillEquipmentTitle: 'Equipment',
    placeEquipmentHint: 'Klicke aufs Feld zum Platzieren (mehrfach möglich · Esc beendet)',
    equipmentScale: 'Größe',
    equipmentRotation: 'Drehung',
    equipmentLabelPlaceholder: 'Beschriftung (optional)…',
    addBoardPlayer: 'Spieler',
    addBoardOpponent: 'Gegner',
    soccerFormationsTitle: 'Formationen (1-Klick)',
    soccerActionsTitle: 'Aktionen',
    soccerActionRun: 'Laufweg',
    soccerActionPass: 'Pass',
    soccerActionDribble: 'Dribbling',
    soccerActionPress: 'Pressing',
    removePlayer: 'Spieler entfernen',
    presentButton: 'Präsentieren',
    presentTitle: 'Präsentationsmodus',
    presentPrev: 'Vorherige Folie',
    presentNext: 'Nächste Folie',
    presentToggleText: 'Notizen & Module',
    presentToggleFullscreen: 'Vollbild',
    presentExitFullscreen: 'Vollbild beenden',
    presentClose: 'Schließen',
    presentHotkeysHint: '← / → Blättern · T Notizen · F Vollbild · Esc Schließen',
    presentNoTextModules: 'Keine Textmodule oder Coaching-Notizen hinterlegt.',
    slotTitle: 'Verknüpfte Playbooks & Boards',
    slotAttachButton: 'Verknüpfen',
    slotEmpty: 'Noch keine Playbooks oder Boards verknüpft.',
    slotLoading: 'Lade Verknüpfungen…',
    slotDeletedBadge: 'Gelöscht',
    slotDeletedHint: 'Original wurde gelöscht',
    slotRemoveAttachment: 'Verknüpfung entfernen',
    slotOpenItem: 'Öffnen',
    slotPickerTitle: 'Bücher oder einzelne Boards verknüpfen',
    slotPickerBooks: 'Bücher',
    slotPickerBoards: 'Einzelne Boards',
    slotPickerNotePlaceholder: 'Optionale Notiz (z. B. Fokus im Training)…',
    slotPickerConfirm: 'Verknüpfen',
    slotPickerEmpty: 'Keine passenden Bücher oder Boards gefunden.',
    slotBookBadge: 'Buch',
    slotBoardBadge: 'Board',
    slotSearchPlaceholder: 'Nach Buch oder Board filtern…',
  },
  en: {
    tabPlaybooks: 'Playbooks',
    tabEditor: 'Play Editor',
    tabFormations: 'Formations',
    newPlaybook: 'New Playbook',
    newPlay: 'New Play',
    importJson: 'Import Playbook JSON',
    importPlayMd: 'Import .play.md',
    exportJson: 'Export JSON',
    downloadPlayMd: '.play.md',
    printPlaybook: 'Print Playbook',
    printPlay: 'Print',
    searchPlaceholder: 'Search plays, formations, or tags…',
    allUnits: 'All Units',
    offense: 'Offense',
    defense: 'Defense',
    specialTeams: 'Special Teams',
    hashLeft: 'Left',
    hashMiddle: 'Middle',
    hashRight: 'Right',
    ballHash: 'Ball Hash',
    mirrorPlay: 'Mirror (L/R)',
    flipVertical: 'Flip at LOS',
    losPosition: 'LOS',
    panFieldMode: 'Drag to pan field view',
    fieldSpanLabel: 'Visible field depth (yards)',
    resetView: 'Center',
    mirrorCopy: 'Mirrored Copy',
    savePlay: 'Save',
    saved: 'Saved',
    saving: 'Saving…',
    deletePlay: 'Delete',
    saveAsFormation: 'Save as Formation',
    opposingFormation: 'Opposing Formation',
    none: 'None',
    routeTools: 'Drawing Tools',
    sidebarTools: 'Tools',
    sidebarPlayerRoute: 'Player & Route',
    sidebarGraphics: 'Graphics',
    sidebarAssignments: 'Assignments',
    sidebarText: 'Text',
    sidebarDetails: 'Details',
    generalToolsTitle: 'General Tools',
    sportToolsTitle: 'Football Tools',
    toolArrow: 'Arrow',
    toolLine: 'Line',
    toolTLine: 'T-Line',
    toolText: 'Text',
    toolBadge: 'Badge',
    toolRect: 'Rect',
    toolTriangle: 'Triangle',
    toolEllipse: 'Ellipse',
    strokeSolid: 'Solid',
    strokeDashed: 'Dashed',
    strokeWavy: 'Wavy',
    shapeFill: 'Fill',
    shapeHeightLabel: 'Height',
    badgeNumberLabel: 'Number',
    drawGeneralPathHint: 'Click points on the field',
    drawGeneralPoints: 'points',
    placeGeneralItemHint: 'Click on the field to place',
    jointSelectedHint: 'Joint selected — pick Arrow, Line, T-Line, or Draw to branch',
    jointBranchingHint: 'Branching from joint — click target points on the field',
    jointInsertHint: 'Double-click line to insert a joint at that spot',
    removeJoint: 'Remove joint',
    deleteHotkeyHint: 'Del',
    addTextModule: 'Add text module',
    textModulesEmpty: 'No text modules yet.',
    blockTitleLabel: 'Module title',
    blockKindFootballMeta: 'Football Details',
    blockKindAssignments: 'Assignments',
    blockKindRichtext: 'Free text',
    blockKindTable: 'Table',
    blockKindChecklist: 'Checklist',
    blockKindMeta: 'Quick facts',
    blockRichtextPlaceholder: 'Coaching points, progression, variations…',
    checklistItemPlaceholder: 'Item / equipment…',
    metaKeyPlaceholder: 'Field',
    metaValuePlaceholder: 'Value',
    addRow: 'Row',
    removeRow: 'Remove row',
    addColumn: 'Column',
    removeColumn: '− Column',
    addChecklistItem: 'Item',
    addMetaField: 'Field',
    moveBlockUp: 'Move up',
    moveBlockDown: 'Move down',
    deleteBlock: 'Remove',
    selectedPlayerLabel: 'Selected',
    routeChoiceTitle: 'Route Selection',
    undo: 'Undo',
    redo: 'Redo',
    moreActions: 'More actions',
    drawModeRoute: 'Route (Arrow)',
    drawModeBlock: 'Block (T-Bar)',
    drawModeMotion: 'Motion (Pre-Snap)',
    drawModeDefensePath: 'Blitz / Path',
    drawModeZone: 'Zone',
    drawModeMan: 'Man-to-Man',
    startDrawingRoute: 'Draw Route / Path',
    startDrawingZone: 'Define Zone on Field',
    startDrawingMan: 'Pick Man Target on Field',
    startDrawingBlock: 'Draw Block Path',
    startDrawingMotion: 'Draw Pre-Snap Motion',
    finishDrawing: 'Finish Drawing',
    clearRoute: 'Clear Action',
    strokeWidthLabel: 'Line Width',
    resetStrokeWidth: 'Reset',
    blockDirectionLabel: 'Block Direction',
    dirAuto: 'Auto',
    dirLeft: 'Left',
    dirRight: 'Right',
    routeDepthLabel: 'Route Depth / Steps',
    routeDepthReset: 'Default',
    preSnapMotionTitle: 'Pre-Snap Motion (chainable)',
    chainedRouteHint: 'Route starts at end of motion',
    clearMotionOnly: 'Remove motion',
    clearPostSnapOnly: 'Remove route/block',
    addDummy: '+ Dummy',
    dummyPanelTitle: 'Edit Opponent Dummy',
    dummyRotationLabel: 'Facing / Shade Angle',
    dummyRotationOff: 'Off',
    removeDummy: 'Remove Dummy',
    resetOpposingFormation: 'Reset Opponent',
    zoneSizeTitle: 'Zone Size (or drag handles)',
    zoneWidthLabel: 'Width',
    zoneDepthLabel: 'Depth',
    manCoverageTitle: 'Man-to-Man Coverage',
    manTagLabel: 'Coverage Tag',
    fieldZoneLabel: 'Field',
    fieldZoneOpen: 'Open',
    fieldZoneRedzone: 'Redzone',
    fieldZoneGoalline: 'Goalline',
    yardLineLabel: 'LOS Yard Line',
    fullFieldOption: 'Full Field',
    drawActionButton: 'Draw',
    viewShiftLabel: 'View',
    assignments: 'Player Assignments',
    coachingNotes: 'Coaching Notes & Reads',
    tagsLabel: 'Tags (comma-separated)',
    readOnlyHint: 'Read-only mode',
    archivedReadOnlyBadge: 'Archived · Read-only',
    lockedReadOnlyBadge: 'Space locked (checkout active) · Read-only',
    guestReadOnlyBadge: 'Guest access · Read-only',
    seasonLabel: 'Season',
    allSeasons: 'All Seasons',
    storageSynced: 'Synced to Storage (.play.md)',
    storageLocalOnly: 'DB cache (Storage optional)',
    noPlaybooksTitle: 'No playbooks yet',
    noPlaybooksHint: 'Create a team playbook for Offense, Defense, or Special Teams, or import a JSON bundle.',
    noPlaysTitle: 'No plays in this playbook',
    noPlaysHint: 'Create your first play from a built-in or custom formation, or import a .play.md file.',
    noPlaySelected: 'No play open in editor',
    noPlaySelectedHint: 'Select a play from the playbook or create a new play.',
    backToPlaybooks: 'Playbooks',
    builtIn: 'Built-in',
    custom: 'Team Template',
    createFromFormation: 'New Play from Formation',
    cancel: 'Cancel',
    create: 'Create',
    playTypeLabel: 'Play Type',
    playTypeNone: 'Uncategorized',
    playTypeCustom: 'Custom type…',
    allPlayTypes: 'All Play Types',
    allFormations: 'All Formations',
    allTags: 'All Tags',
    groupByLabel: 'Group by',
    groupByNone: 'List',
    groupByFormation: 'Formation',
    groupByPlayType: 'Play Type',
    confirmDelete: 'Delete permanently?',
    playersUnitCount: 'Players',
    newFormation: 'New Formation',
    newFormationTitle: 'Create Team Formation',
    editFormationTitle: 'Edit Team Formation',
    duplicateFormationTitle: 'Copy Formation as Team Template',
    editFormation: 'Edit',
    duplicateFormation: 'Copy & customize',
    loadTemplateLabel: 'Load template',
    addPlayer: 'Player',
    workspacePersonal: 'Personal Workspace',
    workspaceTeam: 'Space',
    cloneToWorkspace: 'Clone',
    cloneTitle: 'Clone Playbook to Workspace',
    cloneTargetLabel: 'Target Workspace',
    cloneNewNameLabel: 'Name in Target Workspace',
    cloneSeasonLabel: 'Season',
    cloneAction: 'Clone Now',
    cloneSuccess: 'Playbook cloned successfully',
    visibilityLabel: 'Profile Sharing',
    visibilityPrivate: 'Private (only me)',
    visibilityPublicProfile: 'Public on Profile',
    visibilitySharedUsers: 'Shared with specific users',
    sharedWithPlaceholder: 'Usernames (comma-separated, e.g. coach.anna, qb.lukas)',
    saveVisibility: 'Save Sharing',
    profileTabTitle: 'Shared Playbooks',
    profileTabEmpty: 'This user has not shared any playbooks yet.',
    profileTabPublicBadge: 'Public',
    profileTabSharedBadge: 'Shared',
    printAndExport: 'Print / Export',
    exportStyleLabel: 'Diagram Appearance',
    exportStyleHint: 'Applies to SVG, PNG, and pdfme diagram images',
    exportStyleField: 'Field (Color)',
    exportStylePrint: 'Print (B&W)',
    exportBuiltinSection: 'Built-in Formats',
    exportBrowserPrint: 'Print / Browser PDF',
    exportBrowserPrintHint: 'Direct print layout with assignments',
    exportSvg: 'Export as SVG',
    exportSvgZip: 'All as SVG (.zip)',
    exportSvgHint: 'Scalable vector graphic',
    exportPng: 'Export as PNG',
    exportPngZip: 'All as PNG (.zip)',
    exportPngHint: 'High-resolution image (2×)',
    exportPlayMd: 'Save as .play.md',
    exportPlayMdHint: 'Canonical Markdown format (Git-friendly)',
    exportPdfmeSection: 'PDF Templates (pdfme)',
    exportPdfmeLoading: 'Checking available pdfme templates…',
    exportPdfmeEmpty: 'No pdfme template published for module "playbook".',
    exportPdfmeTemplateLabel: 'Select template',
    exportPdfmeDirect: 'Download PDF',
    exportPdfmeHandoff: 'Edit in pdfme',
    exportPluginsSection: 'Connected Plugins',
    exportDone: 'Export completed successfully.',
    githubButton: 'GitHub / Base Plays',
    githubLoadFormations: 'Load from Repo',
    githubModalTitle: 'GitHub Sync & Base Plays',
    githubTabPublic: 'Base Plays & Repos',
    githubTabSync: 'GitHub Sync (Push/Pull)',
    githubRepoLabel: 'GitHub Repository (owner/repo or URL)',
    githubBasePathLabel: 'Subfolder',
    githubLoadRepo: 'Load',
    githubTargetPlaybook: 'Target Playbook (for plays)',
    githubImportSelected: 'Import Selected',
    githubImportDone: 'Import completed',
    githubPublicLoadError: 'Repository could not be loaded.',
    githubSyncConfigTitle: 'Repository Connection (Workspace)',
    githubTokenLabel: 'Fine-Grained Personal Access Token',
    githubDisconnect: 'Disconnect',
    githubConfigSaved: 'GitHub configuration saved.',
    githubConfigRemoved: 'GitHub connection removed.',
    githubSyncStatusTitle: '3-Way Sync Status',
    githubCheckStatus: 'Check Status',
    githubPushNow: 'Push to GitHub (1 Commit)',
    githubPullNow: 'Pull from GitHub',
    transferMenuLabel: 'Import / Export',
    transferSectionExport: 'Export & Print',
    transferSectionImport: 'Import',
    transferSectionShare: 'Share & Transfer',
    transferSectionGitHub: 'GitHub',
    transferExportPlay: 'Print / export current play',
    transferExportBook: 'Print / export entire book',
    transferImportBookJson: 'Import book (.json)',
    transferImportPlayMd: 'Import single play (.play.md)',
    transferCloneBook: 'Clone to workspace',
    transferShareVisibility: 'Visibility & profile sharing',
    transferGitHubPublic: 'Load base plays & formations',
    transferGitHubSync: 'Sync repository (Push / Pull)',
    transferReasonEditorOnly: 'Editor only',
    transferReasonSelectBook: 'Select a book first',
    transferReasonReadOnly: 'Read-only',
    transferReasonNoTargetWorkspace: 'No writable workspace',
    transferReasonPersonalOnly: 'Personal workspace only',
    bookTypeLabel: 'Book Type',
    sportLabel: 'Sport',
    surfaceLabel: 'Pitch / Surface',
    newBookTitle: 'New Book',
    newBoard: 'New Board',
    packSwitcherTitle: 'Tool Pack',
    drillEquipmentTitle: 'Equipment',
    placeEquipmentHint: 'Click on the field to place (multi-place active · Esc to stop)',
    equipmentScale: 'Size',
    equipmentRotation: 'Rotation',
    equipmentLabelPlaceholder: 'Label (optional)…',
    addBoardPlayer: 'Player',
    addBoardOpponent: 'Opponent',
    soccerFormationsTitle: 'Formations (1-Click)',
    soccerActionsTitle: 'Actions',
    soccerActionRun: 'Run',
    soccerActionPass: 'Pass',
    soccerActionDribble: 'Dribble',
    soccerActionPress: 'Pressing',
    removePlayer: 'Remove player',
    presentButton: 'Present',
    presentTitle: 'Presentation Mode',
    presentPrev: 'Previous slide',
    presentNext: 'Next slide',
    presentToggleText: 'Notes & Modules',
    presentToggleFullscreen: 'Fullscreen',
    presentExitFullscreen: 'Exit fullscreen',
    presentClose: 'Close',
    presentHotkeysHint: '← / → Navigate · T Notes · F Fullscreen · Esc Close',
    presentNoTextModules: 'No text modules or coaching notes available.',
    slotTitle: 'Linked Playbooks & Boards',
    slotAttachButton: 'Link',
    slotEmpty: 'No playbooks or boards linked yet.',
    slotLoading: 'Loading linked items…',
    slotDeletedBadge: 'Deleted',
    slotDeletedHint: 'Original item was deleted',
    slotRemoveAttachment: 'Remove link',
    slotOpenItem: 'Open',
    slotPickerTitle: 'Link books or individual boards',
    slotPickerBooks: 'Books',
    slotPickerBoards: 'Individual Boards',
    slotPickerNotePlaceholder: 'Optional note (e.g. practice focus)…',
    slotPickerConfirm: 'Link selected',
    slotPickerEmpty: 'No matching books or boards found.',
    slotBookBadge: 'Book',
    slotBoardBadge: 'Board',
    slotSearchPlaceholder: 'Filter books or boards…',
  },
};

export function translatePlaybook(locale: UnterstuetzteSprache | string | undefined, key: string): string {
  const lang: UnterstuetzteSprache = locale === 'en' ? 'en' : 'de';
  const dict = PLAYBOOK_WOERTERBUCH[lang] as Record<string, string>;
  return dict[key] ?? (PLAYBOOK_WOERTERBUCH.de as Record<string, string>)[key] ?? key;
}
