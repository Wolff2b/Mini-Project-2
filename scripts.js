// =====================================================================
//  Helper functions
// =====================================================================

function cell(index) {
    return document.getElementById('c' + (index + 1));
}

function setCell(index, mark) {
    cell(index).textContent = mark;
}

function setLabel(id, text) {
    document.getElementById(id).textContent = text;
}

function addChatLine(text) {
    const chatLog = document.getElementById('chat-log');
    chatLog.value += text + '\n';
    chatLog.scrollTop = chatLog.scrollHeight;
}

// Adds a function to each cell that calls everything in cell click
// handlers.  The handlers will need the index rather than the button,
// so it's passed explicitly rather than using event.target .
const cellClickHandlers = [];
for (let i = 0; i < 9; i++) {
    cell(i).onclick = () => {
        for (const handler of [...cellClickHandlers]) {
            handler(i);
        }
    };
}

// Adds a function to the list of handlers and returns
// a function to call to remove the handler.
function onCellClick(handler) {
    cellClickHandlers.push(handler);
    return () => {
        const pos = cellClickHandlers.indexOf(handler);
        if (pos !== -1) cellClickHandlers.splice(pos, 1);
    };
}

// =====================================================================
//  Connection between tabs (Already works)
//  BroadcastChannel sends a message to every other tab that opened a
//  channel with the same name. It never sends back to yourself.
// =====================================================================
class Connection {
    constructor(room) {
        this.id = Math.random().toString(36).slice(2, 6);   // short random id for this tab
        this.channel = new BroadcastChannel('tictactoe-' + room);
        this.handlers = [];

        // Runs every time ANOTHER tab sends something on this channel.
        this.channel.onmessage = (event) => {
            const msg = event.data;
            console.log('received', msg);
            for (const handler of [...this.handlers]) {
                handler(msg);
            }
        };
    }

    // Send a message object to the other tab(s). Adds "from" = this tab's id.
    // Example: conn.send({ type: 'move', index: 4, n: 0 });
    // postMessage is an asynchronous method of BroadcastChannel
    send(msg) {
        const fullMsg = { ...msg, from: this.id };
        console.log('sent', fullMsg);
        this.channel.postMessage(fullMsg);
    }

    // Call handler(msg) for every incoming message.
    // Returns a function that can be called to stop listening
    // Example:
    //   const stop = conn.onMessage(msg => console.log(msg));
    //   stop();
    onMessage(handler) {
        this.handlers.push(handler);
        // When the returned function is called the handler is removed
        // Note: the handler is remembered through the closure
        return () => {
            this.handlers = this.handlers.filter(h => h !== handler);
        };
    }
}

// =====================================================================
//  Connect button + chat (this already works)
// =====================================================================
let conn = null;

document.getElementById('connect-btn').onclick = () => {
    const room = document.getElementById('room-txt').value || 'room-1';
    conn = new Connection(room);
    setLabel('tab-lbl', 'Connected as tab ' + conn.id);

    document.getElementById('connect-btn').disabled = true;
    document.getElementById('room-txt').disabled = true;
    document.getElementById('host-btn').disabled = false;
    document.getElementById('join-btn').disabled = false;
    document.getElementById('chat-txt').disabled = false;
    document.getElementById('chat-btn').disabled = false;

    // Show chat messages from the other tab
    // Note: This is a regular function, not asynchronous.
    // The asynchronous part comes from the fact that postMessage
    // sends messages asynchronously that are queued to be
    // handled one at a time by the channel's onmessage
    // function.
    conn.onMessage((msg) => {
        if (msg.type === 'chat') {
            addChatLine(msg.from + ': ' + msg.text);
        }
    });
};

document.getElementById('chat-btn').onclick = () => {
    const input = document.getElementById('chat-txt');
    if (input.value === '') return;
    conn.send({ type: 'chat', text: input.value });   // Send to the other tab
    addChatLine('me: ' + input.value);
    input.value = '';
};

document.getElementById('host-btn').onclick = () => {
    document.getElementById('host-btn').disabled = true;
    document.getElementById('join-btn').disabled = true;
    startAsHost();
};

document.getElementById('join-btn').onclick = () => {
    document.getElementById('host-btn').disabled = true;
    document.getElementById('join-btn').disabled = true;
    startAsGuest();
};


// #####################################################################
//  The following functions are for you to fill in according
//  to the instructions in the README. You may add additional functions
//  to call from inside these ones if it makes writing the code easier
//  or reading it more understandable.
//
// It is also allowed to turn any of the async functions into promise
// chaining if desired, however I believe it is more difficult. You'll
// be graded on the presence of required functionality, not individual
// functions.
// #####################################################################

const TURN_TIME_MS = 60 * 1000;   // 60 seconds per move
let opponentId = null;            // the other player's tab id 

// ---------------------------------------------------------------------
// Return 'X', 'O', 'draw' or null (game not over yet) depending on the
// state of the board.
// board should be a 9-element array representing each position
// ('X', 'O' or null).
// ---------------------------------------------------------------------
function checkWinner(board) {
    const lines = [
        [0, 1, 2], [3, 4, 5], [6, 7, 8],
        [0, 3, 6], [1, 4, 7], [2, 5, 8],
        [0, 4, 8], [2, 4, 6]
    ];

    // check every line
    for (let i = 0; i < lines.length; i++) {
        const a = lines[i][0];
        const b = lines[i][1];
        const c = lines[i][2];
        if (board[a] != null && board[a] == board[b] && board[a] == board[c]) {
            return board[a];
        }
    }

    // see if theres any empty spots left
    for (let i = 0; i < 9; i++) {
        if (board[i] == null) {
            return null;
        }
    }
    return 'draw';
}

// ---------------------------------------------------------------------
// Wait for a click (as a Promise).
// Resolve with the index of the next click on an empty cell
// (or with null if time runs out, once you add timeoutMs).
// You are given a starter version, but you need to modify it so that
// it keeps waiting for another click if the clicked cell is not empty.
// ---------------------------------------------------------------------
function waitForClick(board, timeoutMs) {
    return new Promise((resolve) => {
        const stop = onCellClick((index) => {
            if (board[index] != null) {
                return; // already taken
            }
            stop();
            resolve(index);
        });

        if (timeoutMs) {
            setTimeout(() => {
                stop();
                resolve(null);
            }, timeoutMs);
        }
    });
}


// ---------------------------------------------------------------------
// Resolve with the next message whose type is in the `types` array
// (or with null if timeoutMs passes first, once you add it).
// ---------------------------------------------------------------------
function waitForMessage(types, timeoutMs) {
    return new Promise((resolve) => {
        const stop = conn.onMessage((msg) => {
            if (!types.includes(msg.type)) {
                return;
            }
            stop();
            resolve(msg);
        });

        if (timeoutMs) {
            setTimeout(() => {
                stop();
                resolve(null);
            }, timeoutMs);
        }
    });
}


// ---------------------------------------------------------------------
// Host: wait for 'hello', remember who sent it (opponentId),
//       reply 'welcome', then call playGame('X').
// Guest: send 'hello' every second until a 'welcome' addressed to
//        this tab arrives, set opponentId to its sender,
//        then call playGame('O').
// ---------------------------------------------------------------------
async function startAsHost() {
    setLabel('game-over-lbl', 'Waiting for someone to join...');

    const msg = await waitForMessage(['hello']);
    opponentId = msg.from;
    conn.send({ type: 'welcome', to: opponentId });

    playGame('X');
}

async function startAsGuest() {
    setLabel('game-over-lbl', 'Looking for a host...');

    let found = false;
    while (!found) {
        conn.send({ type: 'hello' });
        const msg = await waitForMessage(['welcome'], 1000);
        if (msg != null && msg.to == conn.id) {
            opponentId = msg.from;
            found = true;
        }
    }

    playGame('O');
}


// ---------------------------------------------------------------------
// The game loop. myMark is 'X' (host) or 'O' (guest) 
// ---------------------------------------------------------------------
async function playGame(myMark) {
    const board = [null, null, null, null, null, null, null, null, null];
    let turn = 'X';
    let moveNumber = 0;

    setLabel('me-lbl', myMark);
    setLabel('game-over-lbl', '');

    while (checkWinner(board) == null) {
        setLabel('next-lbl', turn);
        const stopTimer = startCountdown(TURN_TIME_MS);

        if (turn == myMark) {
            const index = await waitForClick(board, TURN_TIME_MS);
            stopTimer();

            // took too long
            if (index == null) {
                conn.send({ type: 'forfeit' });
                setLabel('game-over-lbl', 'You ran out of time. You lose.');
                return;
            }

            board[index] = myMark;
            setCell(index, myMark);
            conn.send({ type: 'move', index: index, n: moveNumber });
        } else {
            // wait for the other guy
            const msg = await waitForMessage(['move', 'forfeit'], TURN_TIME_MS + 1000);
            stopTimer();

            if (msg == null || msg.type == 'forfeit') {
                setLabel('game-over-lbl', 'No move from your opponent in time. You win!');
                return;
            }

            board[msg.index] = turn;
            setCell(msg.index, turn);
        }

        moveNumber++;
        if (turn == 'X') {
            turn = 'O';
        } else {
            turn = 'X';
        }
    }

    setLabel('next-lbl', '');
    const winner = checkWinner(board);
    if (winner == 'draw') {
        setLabel('game-over-lbl', "It's a draw!");
    } else if (winner == myMark) {
        setLabel('game-over-lbl', 'You win!');
    } else {
        setLabel('game-over-lbl', 'You lose.');
    }
}


// ---------------------------------------------------------------------
// Show the seconds left in 'timer-lbl'. Return a function that stops it.
// ---------------------------------------------------------------------
function startCountdown(ms) {
    const endTime = Date.now() + ms;
    const show = () => {
        const secondsLeft = Math.max(0, Math.ceil((endTime - Date.now()) / 1000));
        setLabel('timer-lbl', secondsLeft);
    };
    show();
    // This will call show every 0.25 seconds
    const interval = setInterval(show, 250);
    return () => {
        // Stops the interval
        clearInterval(interval);
        setLabel('timer-lbl', '');
    };
}