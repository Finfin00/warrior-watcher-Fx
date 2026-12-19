# Warrior Watcher - controllo 24/7 gratuito con notifiche sul telefono

Controlla oro, Bitcoin ed Ethereum ogni 5 minuti con la strategia FXT1 (versione provvisoria) e ti manda una notifica sull'iPhone quando compare un segnale. Gira sui server gratuiti di GitHub: il tuo PC puo' restare spento.

## Cosa ti serve (tutto gratis)
1. L'app **ntfy** sull'iPhone (App Store, cerca "ntfy").
2. Un account **GitHub** (github.com, "Sign up").

## Passo 1 - Notifiche sul telefono
1. Apri ntfy, tocca **+** (Subscribe to topic).
2. Come nome scrivi una frase lunga e unica che solo tu conosci, per esempio `warrior-k7q2m9x4p8w3-dic26`. Chi conosce il nome puo' leggere i tuoi messaggi: non condividerlo.
3. Tocca Subscribe e lascia attive le notifiche per l'app (iPhone: Impostazioni > Notifiche > ntfy).

## Passo 2 - Il deposito su GitHub
1. Su GitHub: **+ in alto a destra > New repository**. Nome: `warrior-watcher`. Scegli **Public** (con un deposito pubblico i minuti di calcolo sono gratuiti senza limite). Crea.
2. Metti dentro i file di questa cartella: **Add file > Upload files** e trascina `watcher.js`, `engine.js`, `markets.json`, `state.json`, `README.md`. Premi Commit.
3. Il file del programmatore automatico deve stare in una cartella con questo percorso preciso: `.github/workflows/watch.yml`. Su GitHub premi **Add file > Create new file**, nel nome scrivi `.github/workflows/watch.yml` (le barre creano le cartelle), incolla il contenuto del file `watch.yml` e premi Commit.

## Passo 3 - Il tuo nome segreto
1. Nel deposito: **Settings > Secrets and variables > Actions > New repository secret**.
2. Name: `NTFY_TOPIC`. Secret: il nome che hai scelto al Passo 1. Salva. (Il nome non compare mai nel codice, quindi resta privato anche se il deposito e' pubblico.)

## Passo 4 - Prova
1. Scheda **Actions**. Se chiede di attivare i flussi di lavoro, confermi.
2. Scegli **Warrior Watcher > Run workflow**, spunta **Invia solo una notifica di prova** e avvia. In circa un minuto deve arrivare "Test Warrior Watcher" sul telefono.
3. Rilancia senza la spunta: il registro mostra per ogni mercato verdetto e motivo (ASPETTA oppure SELL/BUY).
Da quel momento parte da solo ogni 5 minuti.

## Cosa ricevi
- Un messaggio per ogni segnale: direzione, entrata, SL, TP1/TP2/TP3, setup. Mai due volte per la stessa candela.
- Un messaggio al giorno verso le 07:00 UTC: "Warrior Watcher attivo". Se smette di arrivare, controlla la scheda Actions.

## Limiti da conoscere
- GitHub non garantisce la puntualita': le esecuzioni possono arrivare con qualche minuto di ritardo. Il messaggio riporta l'ora di chiusura della candela: controlla sempre il prezzo sul tuo grafico.
- L'oro viene da Yahoo Finance (fonte non ufficiale, prezzo vicino a quello del tuo broker ma non identico) e nel weekend il mercato e' chiuso: il registro scrive "mercato chiuso". Le cripto girano anche sabato e domenica (fonte Kraken).
- GitHub puo' sospendere i flussi programmati di un deposito senza attivita' per 60 giorni. Se i messaggi giornalieri si fermano, apri Actions e riattiva.
- La strategia FXT1 e' provvisoria: nel test sullo storico dell'oro non ha superato il caso. Il watcher e' pronto per accogliere la versione migliorata e le nuove strategie.

## Cambiare mercati e timeframe
Apri `markets.json` e modifica. Esempio di una nuova cripto:
`{ "id": "SOLUSD", "label": "Solana", "source": "kraken", "pair": "SOLUSD", "tf": 15 }`
Timeframe consentiti: multipli di 5 minuti (10, 15, 20, 30).
Per le cripto e per i mercati non oro SL e TP sono calcolati in base alla volatilita' (ATR), per l'oro in dollari come nella strategia.
