// --- Variables globales et initialisation ---
let peer; // L'objet PeerJS, commun à tous
let isHost = false;
let hostConnections = {}; // Tableau pour l'hôte qui stocke les connexions des joueurs
let playerConn; // La connexion du joueur vers l'hôte
let timerInterval;
let votes = {};
let gameData = { players: [], roles: {}, phase: 'join' };
let firstNight = true; // Nouveau : Variable pour la première nuit seulement

// Variables pour les actions de nuit et de fin de partie
let nightActions = {};
let playersWhoActed = {};
let lovers = []; // Liste des amoureux désignés par Cupidon
let timerEndTime; // Nouveau : Heure de fin du chrono

// --- Récupération des éléments HTML ---
const homeScreen = document.getElementById('home-screen');
const gameLobby = document.getElementById('game-lobby');
const gameContainer = document.getElementById('game-container');
const createGameBtn = document.getElementById('create-game-btn');
const joinGameBtn = document.getElementById('join-game-btn');
const gameCodeInput = document.getElementById('game-code-input');
const lobbyCode = document.getElementById('lobby-code');
const playerList = document.getElementById('player-list');
const startGameBtn = document.getElementById('start-game-btn');
const messagesDisplay = document.getElementById('messages-display');
const messageInput = document.getElementById('message-input');
const sendMessageBtn = document.getElementById('send-message-btn');
const timerElement = document.getElementById('timer');
const currentPhaseElement = document.getElementById('current-phase');
const playerRoleElement = document.getElementById('player-role');
const voteListElement = document.getElementById('vote-list');
const chatSection = document.getElementById('chat-section');
const actionSection = document.getElementById('action-section');
const actionListElement = document.getElementById('action-list');
const hostNameInput = document.getElementById('host-name-input');
const wolfChatSection = document.getElementById('wolf-chat-section');
const wolfMessagesDisplay = document.getElementById('wolf-messages-display');
const wolfMessageInput = document.getElementById('wolf-message-input');
const wolfSendMessageBtn = document.getElementById('wolf-send-message-btn');

// Liste de mots pour la génération de codes de partie
const words = [
    "soleil", "lune", "etoile", "riviere", "foret", "montagne", "vent", "pluie", "nuage", "ocean",
    "feuille", "arbre", "fleur", "herbe", "caillou", "rocher", "sable", "neige", "glace", "terre",
    "rouge", "vert", "bleu", "jaune", "blanc", "noir", "gris", "rose", "violet", "orange",
    "rapide", "lent", "grand", "petit", "gros", "mince", "fort", "faible", "doux", "dur",
    "joie", "triste", "calme", "furieux", "gentil", "mechant", "drole", "serieux", "vieux", "jeune"
];

function generateGameCode() {
    const word1 = words[Math.floor(Math.random() * words.length)];
    const word2 = words[Math.floor(Math.random() * words.length)];
    const word3 = words[Math.floor(Math.random() * words.length)];
    return `${word1}-${word2}-${word3}`;
}

// --- Logique de l'hôte ---
createGameBtn.addEventListener('click', () => {
    isHost = true;
    const hostName = hostNameInput.value || "Hôte";
    const gameCode = generateGameCode();
    peer = new Peer(gameCode);

    peer.on('open', (id) => {
        gameData.players.push({ id: id, name: hostName, isAlive: true });
        updatePlayerList();
        
        lobbyCode.textContent = id;
        console.log('Je suis l\'hôte avec l\'ID :', id);
        homeScreen.style.display = 'none';
        gameLobby.style.display = 'block';
    });
    
    peer.on('connection', (connection) => {
        console.log('Nouveau joueur connecté : ', connection.peer);
        hostConnections[connection.peer] = connection;
        
        connection.on('data', (data) => {
            console.log('Données reçues de ' + connection.peer + ' :', data);
            if (data.type === 'join') {
                gameData.players.push({ id: connection.peer, name: data.name, isAlive: true });
                updatePlayerList();
                sendUpdatedPlayerList();
            } else if (data.type === 'chat_message') {
                displayMessage(data.name, data.message);
                broadcastMessage(data.name, data.message);
            } else if (data.type === 'wolf_chat_message') {
                broadcastWolfMessage(data.name, data.message);
            } else if (data.type === 'vote_message') {
                handleVote(data.voter.id, data.target.id);
                broadcastVoteMessage(data.voter, data.target);
            } else if (data.type === 'night_action') {
                handleNightAction(data.actorId, data.role, data.targetId, data.actionType);
            }
        });
    });
});

// --- Logique du joueur ---
joinGameBtn.addEventListener('click', () => {
    isHost = false;
    const gameCode = gameCodeInput.value;
    const playerName = prompt("Entrez votre nom de joueur :");
    
    peer = new Peer();
    
    peer.on('open', (id) => {
        console.log('Mon ID joueur est :', id);
        playerConn = peer.connect(gameCode);
        
        playerConn.on('open', () => {
            playerConn.send({ type: 'join', name: playerName });
            homeScreen.style.display = 'none';
            gameLobby.style.display = 'block';
            startGameBtn.style.display = 'none';
        });
        
        playerConn.on('data', (data) => {
            console.log('Données du jeu reçues :', data);
            if (data.type === 'update_players') {
                gameData.players = data.players;
                updatePlayerList();
            } else if (data.type === 'start_game') {
                gameData = data.gameData;
                gameLobby.style.display = 'none';
                gameContainer.style.display = 'block';
                updateGameUI();
            } else if (data.type === 'chat_message') {
                displayMessage(data.name, data.message);
            } else if (data.type === 'wolf_chat_message') {
                displayWolfMessage(data.name, data.message);
            } else if (data.type === 'phase_change') {
                gameData.phase = data.phase;
                updateGameUI();
                if (data.phase === 'jour') {
                    startTimer(300, endDayPhase);
                } else if (data.phase === 'nuit') {
                    startTimer(data.duration, endNightPhase);
                }
            } else if (data.type === 'vote_message') {
                const voterName = data.voter.name;
                const targetName = data.target.name;
                displayMessage('Annonce du vote', `${voterName} a voté pour ${targetName}.`);
            } else if (data.type === 'game_over') {
                alert(data.message);
                window.location.reload();
            } else if (data.type === 'role_info') {
                alert(`Le rôle de ${data.targetName} est : ${data.roleName}`);
            } else if (data.type === 'lovers_info') {
                const lover1 = gameData.players.find(p => p.id === data.lovers[0]);
                const lover2 = gameData.players.find(p => p.id === data.lovers[1]);
                alert(`Cupidon vous a désigné comme amoureux ! Vous êtes liés avec ${data.loverName}.`);
                lovers.push(data.loverId);
                lovers.push(peer.id);
            }
        });
    });
});

// --- Gestion du démarrage de la partie (pour l'hôte) ---
startGameBtn.addEventListener('click', () => {
    if (isHost) {
        if (gameData.players.length < 2) {
            alert("Il faut au moins deux joueurs pour commencer une partie !");
            return;
        }
        startGame();
    }
});

function startGame() {
    console.log("Lancement de la partie !");
    assignRoles();
    gameData.phase = 'nuit'; // La partie commence par la nuit
    firstNight = true; // S'assure que chaque nouvelle partie commence par une première nuit
    
    // L'hôte s'envoie ses propres données de jeu
    gameData.roles[peer.id] = gameData.roles[peer.id];
    
    gameData.players.forEach(player => {
        const conn = hostConnections[player.id];
        if (player.id === peer.id) {
            updateGameUI();
        } else if (conn && conn.open) {
            conn.send({ 
                type: 'start_game', 
                gameData: {
                    players: gameData.players,
                    roles: gameData.roles, // Envoi de tous les rôles
                    phase: gameData.phase
                }
            });
        }
    });
    startNightPhase();
}

function startDayPhase() {
    gameData.phase = 'jour';
    currentPhaseElement.textContent = "Phase de jour";
    for (let peerId in hostConnections) {
        if (hostConnections[peerId].open) {
            hostConnections[peerId].send({
                type: 'phase_change',
                phase: 'jour'
            });
        }
    }
    updateGameUI();
    startTimer(300, endDayPhase);
}

function endDayPhase() {
    console.log("Fin de la phase de jour. Décompte des votes...");
    const voteCounts = {};
    const alivePlayers = gameData.players.filter(p => p.isAlive);
    
    alivePlayers.forEach(p => voteCounts[p.id] = 0);
    
    for (const voterId in votes) {
        const targetId = votes[voterId];
        if (voteCounts.hasOwnProperty(targetId)) {
            voteCounts[targetId]++;
        }
    }
    console.log("Résultats des votes :", voteCounts);
    
    let executedPlayerId = null;
    let maxVotes = -1;
    let tie = false;
    
    for (const playerId in voteCounts) {
        if (voteCounts[playerId] > maxVotes) {
            maxVotes = voteCounts[playerId];
            executedPlayerId = playerId;
            tie = false;
        } else if (voteCounts[playerId] === maxVotes) {
            tie = true;
        }
    }

    if (!executedPlayerId || tie) {
        alert("Personne n'a été exécuté à cause d'une égalité des votes ou d'aucun vote.");
    } else {
        const executedPlayer = gameData.players.find(p => p.id === executedPlayerId);
        executedPlayer.isAlive = false;
        alert(`Le joueur exécuté est : ${executedPlayer.name} (${gameData.roles[executedPlayerId]})`);
        checkLovers(executedPlayerId);
    }
    
    votes = {}; // Réinitialise les votes pour le prochain tour
    
    if (isGameOver()) {
        announceWinner();
    } else {
        startNightPhase();
    }
}

function startNightPhase() {
    console.log("Début de la phase de nuit.");
    gameData.phase = 'nuit';
    updateGameUI();
    nightActions = {};
    playersWhoActed = {};
    let nightDuration = firstNight ? 60 : 180;
    
    for (let peerId in hostConnections) {
        if (hostConnections[peerId].open) {
            hostConnections[peerId].send({
                type: 'phase_change',
                phase: 'nuit',
                duration: nightDuration
            });
        }
    }
    startTimer(nightDuration, endNightPhase);
}

function endNightPhase() {
    console.log("Fin de la phase de nuit. Résolution des actions...");
    let devouredPlayerId = null;
    let savedPlayerId = null;
    let poisonPlayerId = null;
    let healingPlayerId = null;
    firstNight = false; // La première nuit est terminée
    
    // Loups-garous
    const wolfActions = nightActions['loup-garou'] || [];
    if (wolfActions.length > 0) {
        devouredPlayerId = wolfActions[0].targetId;
    }

    // Médecin
    const doctorActions = nightActions['medecin'] || [];
    if (doctorActions.length > 0) {
        savedPlayerId = doctorActions[0].targetId;
    }

    // Sorcière
    const witchActions = nightActions['sorcière'] || [];
    if (witchActions.length > 0) {
        const witchAction = witchActions[0];
        if (witchAction.actionType === 'heal') {
            healingPlayerId = witchAction.targetId;
        }
        if (witchAction.actionType === 'poison') {
            poisonPlayerId = witchAction.targetId;
        }
    }

    // Application des actions
    if (devouredPlayerId && devouredPlayerId !== savedPlayerId && devouredPlayerId !== healingPlayerId) {
        const devouredPlayer = gameData.players.find(p => p.id === devouredPlayerId);
        devouredPlayer.isAlive = false;
        alert(`${devouredPlayer.name} a été dévoré(e) par les loups-garous !`);
        checkLovers(devouredPlayerId);
    } else {
        alert("Personne n'a été dévoré(e) cette nuit.");
    }

    if (poisonPlayerId) {
        const poisonedPlayer = gameData.players.find(p => p.id === poisonPlayerId);
        poisonedPlayer.isAlive = false;
        alert(`${poisonedPlayer.name} a été empoisonné(e) par la sorcière !`);
        checkLovers(poisonPlayerId);
    }
    
    if (isGameOver()) {
        announceWinner();
    } else {
        startDayPhase();
    }
}

function checkLovers(deadPlayerId) {
    if (lovers.includes(deadPlayerId)) {
        const otherLoverId = lovers.find(id => id !== deadPlayerId);
        const otherLover = gameData.players.find(p => p.id === otherLoverId);
        if (otherLover.isAlive) {
            otherLover.isAlive = false;
            alert(`${otherLover.name} est mort(e) de chagrin. Les amoureux étaient ${gameData.players.find(p => p.id === lovers[0]).name} et ${gameData.players.find(p => p.id === lovers[1]).name}.`);
        }
    }
}

function isGameOver() {
    const alivePlayers = gameData.players.filter(p => p.isAlive);
    const wolves = alivePlayers.filter(p => gameData.roles[p.id] === 'loup-garou');
    const villagers = alivePlayers.filter(p => gameData.roles[p.id] !== 'loup-garou');

    // Condition de victoire des amoureux
    const aliveLovers = lovers.filter(id => gameData.players.find(p => p.id === id).isAlive);
    if (lovers.length === 2 && aliveLovers.length === 2 && alivePlayers.length === 2) {
        const lover1 = gameData.players.find(p => p.id === lovers[0]);
        const lover2 = gameData.players.find(p => p.id === lovers[1]);
        if ((gameData.roles[lover1.id] === 'loup-garou' && gameData.roles[lover2.id] !== 'loup-garou') || (gameData.roles[lover1.id] !== 'loup-garou' && gameData.roles[lover2.id] === 'loup-garou')) {
            return 'lovers';
        }
    }

    if (wolves.length === 0) {
        return 'villageois';
    }
    if (wolves.length >= villagers.length) {
        return 'loup-garou';
    }
    return false;
}

function announceWinner() {
    const winner = isGameOver();
    let message = '';
    if (winner === 'villageois') {
        message = "Les villageois ont gagné ! 🎉";
    } else if (winner === 'loup-garou') {
        message = "Les loups-garous ont gagné ! 🐺";
    } else if (winner === 'lovers') {
        message = "Les amoureux ont gagné ! ❤️";
    }
    
    for (let peerId in hostConnections) {
        if (hostConnections[peerId].open) {
            hostConnections[peerId].send({
                type: 'game_over',
                message: message
            });
        }
    }
    alert(message);
    window.location.reload(); // Recommence une nouvelle partie
}


// --- Fonctions utilitaires ---
function updatePlayerList() {
    playerList.innerHTML = '';
    gameData.players.forEach(player => {
        const li = document.createElement('li');
        li.textContent = `${player.name} (${player.isAlive ? 'Vivant' : 'Mort'})`;
        if (!player.isAlive) {
            li.style.textDecoration = 'line-through';
        }
        playerList.appendChild(li);
    });
}

function sendUpdatedPlayerList() {
    for (let peerId in hostConnections) {
        if (hostConnections[peerId].open) {
            hostConnections[peerId].send({
                type: 'update_players',
                players: gameData.players
            });
        }
    }
}

function assignRoles() {
    const allRoles = ['villageois', 'voyante', 'loup-garou', 'loup-garou', 'sorcière', 'medecin', 'Cupidon']; 
    
    const shuffledRoles = allRoles.sort(() => 0.5 - Math.random());
    
    gameData.players.forEach((player, index) => {
        gameData.roles[player.id] = shuffledRoles[index % shuffledRoles.length];
    });
    console.log('Rôles attribués :', gameData.roles);
}

// --- Fonctions pour le chat, le vote et l'interface de jeu ---
function updateGameUI() {
    gameLobby.style.display = 'none';
    gameContainer.style.display = 'block';
    
    const myRole = gameData.roles[peer.id];
    playerRoleElement.textContent = `Votre rôle : ${myRole}`;
    currentPhaseElement.textContent = `Phase : ${gameData.phase}`;
    updatePlayerList();

    voteListElement.innerHTML = '';
    actionListElement.innerHTML = '';
    chatSection.style.display = 'none';
    wolfChatSection.style.display = 'none';
    actionSection.style.display = 'none';

    const myPlayer = gameData.players.find(p => p.id === peer.id);
    
    if (gameData.phase === 'jour') {
        chatSection.style.display = 'block';
        actionSection.style.display = 'block';

        if (myPlayer.isAlive) {
            const alivePlayers = gameData.players.filter(p => p.isAlive && p.id !== peer.id);
            alivePlayers.forEach(player => {
                const li = document.createElement('li');
                li.textContent = player.name;
                const voteButton = document.createElement('button');
                voteButton.textContent = "Voter";
                voteButton.addEventListener('click', () => { sendVote(player.id); });
                li.appendChild(voteButton);
                voteListElement.appendChild(li);
            });
        } else {
            voteListElement.textContent = "Vous êtes mort et ne pouvez pas voter.";
        }
    } else if (gameData.phase === 'nuit') {
        actionSection.style.display = 'block';
        
        if (!myPlayer.isAlive) {
            actionListElement.textContent = "Vous êtes mort et ne pouvez pas agir.";
            return;
        }

        const alivePlayers = gameData.players.filter(p => p.isAlive);
        
        // Chat loup-garou
        if (myRole === 'loup-garou') {
            wolfChatSection.style.display = 'block';
        }

        if (firstNight && myRole !== 'Cupidon') {
            actionListElement.textContent = "Vous n'avez pas d'action spéciale pour cette nuit.";
            return;
        }
        
        if (myRole === 'Cupidon') {
            actionListElement.innerHTML = `<h4>Qui voulez-vous lier d'amour ?</h4>`;
            alivePlayers.forEach(player => {
                const li = document.createElement('li');
                li.textContent = player.name;
                const actionButton = document.createElement('button');
                actionButton.textContent = "Lier";
                actionButton.addEventListener('click', () => { sendNightAction('Cupidon', player.id); });
                li.appendChild(actionButton);
                actionListElement.appendChild(li);
            });
        } else if (!firstNight) {
             switch (myRole) {
                case 'loup-garou':
                    actionListElement.innerHTML = `<h4>Qui voulez-vous dévorer ?</h4>`;
                    alivePlayers.filter(p => gameData.roles[p.id] !== 'loup-garou').forEach(player => {
                        const li = document.createElement('li');
                        li.textContent = player.name;
                        const actionButton = document.createElement('button');
                        actionButton.textContent = "Dévorer";
                        actionButton.addEventListener('click', () => { sendNightAction('loup-garou', player.id); });
                        li.appendChild(actionButton);
                        actionListElement.appendChild(li);
                    });
                    break;
                case 'voyante':
                    actionListElement.innerHTML = `<h4>Quel rôle voulez-vous voir ?</h4>`;
                    alivePlayers.filter(p => p.id !== peer.id).forEach(player => {
                        const li = document.createElement('li');
                        li.textContent = player.name;
                        const actionButton = document.createElement('button');
                        actionButton.textContent = "Voir";
                        actionButton.addEventListener('click', () => { sendNightAction('voyante', player.id); });
                        li.appendChild(actionButton);
                        actionListElement.appendChild(li);
                    });
                    break;
                case 'medecin':
                    actionListElement.innerHTML = `<h4>Qui voulez-vous sauver ?</h4>`;
                    alivePlayers.forEach(player => {
                        const li = document.createElement('li');
                        li.textContent = player.name;
                        const actionButton = document.createElement('button');
                        actionButton.textContent = "Sauver";
                        actionButton.addEventListener('click', () => { sendNightAction('medecin', player.id); });
                        li.appendChild(actionButton);
                        actionListElement.appendChild(li);
                    });
                    break;
                case 'sorcière':
                    actionListElement.innerHTML = `<h4>Utilisez vos potions</h4>`;
                    alivePlayers.forEach(player => {
                        const li = document.createElement('li');
                        li.textContent = player.name;
                        const healButton = document.createElement('button');
                        healButton.textContent = "Potion de vie";
                        healButton.addEventListener('click', () => { sendNightAction('sorcière', player.id, 'heal'); });
                        const poisonButton = document.createElement('button');
                        poisonButton.textContent = "Potion de mort";
                        poisonButton.addEventListener('click', () => { sendNightAction('sorcière', player.id, 'poison'); });
                        li.appendChild(healButton);
                        li.appendChild(poisonButton);
                        actionListElement.appendChild(li);
                    });
                    break;
                default:
                    actionListElement.textContent = "Vous n'avez pas d'action spéciale pour la nuit.";
            }
        }
    }
}

function sendNightAction(role, targetId, actionType = null) {
    if (isHost) {
        handleNightAction(peer.id, role, targetId, actionType);
    } else {
        playerConn.send({
            type: 'night_action',
            actorId: peer.id,
            role: role,
            targetId: targetId,
            actionType: actionType
        });
    }
}

function handleNightAction(actorId, role, targetId, actionType = null) {
    if (!nightActions[role]) {
        nightActions[role] = [];
    }
    
    if (playersWhoActed[actorId]) {
        console.log("Ce joueur a déjà agi cette nuit.");
        return;
    }

    if (role === 'loup-garou') {
        const actor = gameData.players.find(p => p.id === actorId);
        const target = gameData.players.find(p => p.id === targetId);
        broadcastWolfMessage(actor.name, `J'ai choisi de dévorer ${target.name}.`);
    }

    if (role === 'Cupidon') {
        nightActions[role].push({
            actorId: actorId,
            targetId: targetId
        });
        if (nightActions[role].length === 2) {
            lovers = nightActions[role].map(action => action.targetId);
            const lover1 = gameData.players.find(p => p.id === lovers[0]);
            const lover2 = gameData.players.find(p => p.id === lovers[1]);
            
            // Notifier les amoureux
            for (let peerId in hostConnections) {
                if (lovers.includes(peerId) && hostConnections[peerId].open) {
                    const otherLoverName = (peerId === lover1.id) ? lover2.name : lover1.name;
                    const otherLoverId = (peerId === lover1.id) ? lover2.id : lover1.id;
                    hostConnections[peerId].send({
                        type: 'lovers_info',
                        loverName: otherLoverName,
                        loverId: otherLoverId
                    });
                }
            }
        }
    } else {
        nightActions[role].push({
            actorId: actorId,
            targetId: targetId,
            actionType: actionType
        });
    }

    playersWhoActed[actorId] = true;
    
    if (role === 'voyante') {
        const targetPlayer = gameData.players.find(p => p.id === targetId);
        const targetRole = gameData.roles[targetId];
        
        const conn = hostConnections[actorId];
        if (conn && conn.open) {
            conn.send({
                type: 'role_info',
                targetName: targetPlayer.name,
                roleName: targetRole
            });
        }
    }

    console.log("Actions de nuit enregistrées :", nightActions);
}

function sendVote(targetId) {
    const voter = gameData.players.find(p => p.id === peer.id);
    const target = gameData.players.find(p => p.id === targetId);

    if (isHost) {
        handleVote(voter.id, target.id);
        broadcastVoteMessage(voter, target);
    } else {
        playerConn.send({ type: 'vote_message', voter: voter, target: target });
    }
}

function handleVote(voterId, targetId) {
    votes[voterId] = targetId;
    console.log(`Vote de ${voterId} pour ${targetId}. Votes actuels :`, votes);
}

function broadcastVoteMessage(voter, target) {
    displayMessage('Annonce du vote', `${voter.name} a voté pour ${target.name}.`);
    for (let peerId in hostConnections) {
        if (hostConnections[peerId].open) {
            hostConnections[peerId].send({
                type: 'vote_message',
                voter: voter,
                target: target
            });
        }
    }
}

function startTimer(duration, callback) {
    if (timerInterval) clearTimeout(timerInterval); // Assurez-vous que le timer précédent est arrêté
    timerEndTime = Date.now() + duration * 1000;
    
    function updateTimer() {
        const remainingTime = Math.max(0, timerEndTime - Date.now());
        const minutes = Math.floor(remainingTime / 60000);
        const seconds = Math.floor((remainingTime % 60000) / 1000);
        
        const displayMinutes = String(minutes).padStart(2, '0');
        const displaySeconds = String(seconds).padStart(2, '0');
        
        timerElement.textContent = `Temps restant : ${displayMinutes}:${displaySeconds}`;

        if (remainingTime <= 0) {
            clearTimeout(timerInterval);
            callback();
        } else {
            timerInterval = setTimeout(updateTimer, 1000);
        }
    }
    updateTimer();
}

function displayMessage(sender, message) {
    const messageElement = document.createElement('div');
    messageElement.textContent = `${sender}: ${message}`;
    messagesDisplay.appendChild(messageElement);
    messagesDisplay.scrollTop = messagesDisplay.scrollHeight;
}

function displayWolfMessage(sender, message) {
    const messageElement = document.createElement('div');
    messageElement.textContent = `${sender}: ${message}`;
    wolfMessagesDisplay.appendChild(messageElement);
    wolfMessagesDisplay.scrollTop = wolfMessagesDisplay.scrollHeight;
}

function sendMessage(isWolfMessage = false) {
    const messageInput = isWolfMessage ? wolfMessageInput : document.getElementById('message-input');
    const message = messageInput.value;
    if (message.trim() === '') return;

    const myName = gameData.players.find(p => p.id === peer.id).name;
    const chatMessage = {
        type: isWolfMessage ? 'wolf_chat_message' : 'chat_message',
        name: myName,
        message: message
    };

    if (isHost) {
        if (isWolfMessage) {
            displayWolfMessage(myName, message);
            broadcastWolfMessage(myName, message);
        } else {
            displayMessage(myName, message);
            broadcastMessage(myName, message);
        }
    } else {
        playerConn.send(chatMessage);
    }

    messageInput.value = '';
}

function broadcastMessage(senderName, message) {
    for (let peerId in hostConnections) {
        if (hostConnections[peerId].open) {
            hostConnections[peerId].send({
                type: 'chat_message',
                name: senderName,
                message: message
            });
        }
    }
}

function broadcastWolfMessage(senderName, message) {
    const wolfPlayers = gameData.players.filter(p => gameData.roles[p.id] === 'loup-garou');
    wolfPlayers.forEach(wolf => {
        const conn = hostConnections[wolf.id];
        if (wolf.id === peer.id) {
            displayWolfMessage(senderName, message);
        } else if (conn && conn.open) {
            conn.send({
                type: 'wolf_chat_message',
                name: senderName,
                message: message
            });
        }
    });
}

sendMessageBtn.addEventListener('click', () => sendMessage(false));
messageInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { sendMessage(false); }
});

wolfSendMessageBtn.addEventListener('click', () => sendMessage(true));
wolfMessageInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { sendMessage(true); }
});