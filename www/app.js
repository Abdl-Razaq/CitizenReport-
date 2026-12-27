window.addEventListener("error", (e) => {
    const errBox = document.getElementById("authError");
      if (errBox) errBox.textContent = "JS Error: " + e.message + " (line " + e.lineno + ")";
      });
      window.addEventListener("unhandledrejection", (e) => {
        const errBox = document.getElementById("authError");
          if (errBox) errBox.textContent = "Promise Error: " + e.reason;
          });

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";


// ==========================================
// 1. PASTE YOUR FIREBASE CONFIG OBJECT HERE
// ==========================================


const firebaseConfig = {
  apiKey: "AIzaSyCuMeVnFNzaexupun-Bu4NKQW0OIuoEvSc",
  authDomain: "citizen-report-3130e.firebaseapp.com",
  projectId: "citizen-report-3130e",
  storageBucket: "citizen-report-3130e.firebasestorage.app",
  messagingSenderId: "813742923642",
  appId: "1:813742923642:web:37f4aeb48d571d112dc0c3"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);



// ==========================================
// 2. DOM ELEMENTS & STATE
// ==========================================
let isSignUpMode = false;
let currentUser = null;
let allIncidents = [];
let initialLoadDone = false;

const authSection = document.getElementById("authSection");
const appSection = document.getElementById("appSection");
const logoutBtn = document.getElementById("logoutBtn");
const authForm = document.getElementById("authForm");
const authTitle = document.getElementById("authTitle");
const authSubmitBtn = document.getElementById("authSubmitBtn");
const authSwitchPrompt = document.getElementById("authSwitchPrompt");
const toggleAuthMode = document.getElementById("toggleAuthMode");
const authError = document.getElementById("authError");
const notifyBanner = document.getElementById("notifyBanner");

// ==========================================
// 3. AUTHENTICATION (Feature #8)
// ==========================================
toggleAuthMode.addEventListener("click", (e) => {
  e.preventDefault();
  isSignUpMode = !isSignUpMode;
  authTitle.textContent = isSignUpMode ? "Create Account" : "Sign In";
  authSubmitBtn.textContent = isSignUpMode ? "Sign Up" : "Login";
  authSwitchPrompt.textContent = isSignUpMode ? "Already have an account?" : "Don't have an account?";
  toggleAuthMode.textContent = isSignUpMode ? "Sign In" : "Create Account";
  authError.textContent = "";
});

authForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("authEmail").value.trim();
  const password = document.getElementById("authPassword").value;
  authError.textContent = "";

  try {
    if (isSignUpMode) {
      await createUserWithEmailAndPassword(auth, email, password);
    } else {
      await signInWithEmailAndPassword(auth, email, password);
    }
  } catch (err) {
    authError.textContent = err.message.replace("Firebase: ", "");
  }
});

logoutBtn.addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, (user) => {
  currentUser = user;
  if (user) {
    authSection.classList.add("hidden");
    appSection.classList.remove("hidden");
    logoutBtn.classList.remove("hidden");
    requestNotificationPermission();
    listenToIncidents();
  } else {
    authSection.classList.remove("hidden");
    appSection.classList.add("hidden");
    logoutBtn.classList.add("hidden");
  }
});

// ==========================================
// 4. NAVIGATION TABS
// ==========================================
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach((c) => c.classList.add("hidden"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.tab).classList.remove("hidden");
  });
});

// ==========================================
// 5. GEOLOCATION & IMAGE COMPRESSION (Features #6 & #7)
// ==========================================
const getLocationBtn = document.getElementById("getLocationBtn");
const incLat = document.getElementById("incLat");
const incLng = document.getElementById("incLng");
const geoStatus = document.getElementById("geoStatus");

getLocationBtn.addEventListener("click", () => {
  if (!navigator.geolocation) {
    geoStatus.textContent = "Geolocation is not supported on this device.";
    return;
  }
  geoStatus.textContent = "Detecting GPS coordinates...";
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      incLat.value = pos.coords.latitude.toFixed(6);
      incLng.value = pos.coords.longitude.toFixed(6);
      geoStatus.textContent = "GPS location captured!";
    },
    (err) => {
      geoStatus.textContent = "GPS unavailable (" + err.message + "). You can type coordinates manually.";
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
});

// Compress image to Base64 so it stores reliably in Firestore without paid Storage
function compressImageToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const maxWidth = 650;
        const scale = Math.min(1, maxWidth / img.width);
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.7));
      };
      img.onerror = reject;
      img.src = event.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

const incPhoto = document.getElementById("incPhoto");
const photoPreview = document.getElementById("photoPreview");

incPhoto.addEventListener("change", async () => {
  if (incPhoto.files && incPhoto.files[0]) {
    const base64 = await compressImageToBase64(incPhoto.files[0]);
    photoPreview.src = base64;
    photoPreview.classList.remove("hidden");
  }
});

// ==========================================
// 6. SUBMIT NEW INCIDENT (Feature #1)
// ==========================================
const incidentForm = document.getElementById("incidentForm");
const submitIncidentBtn = document.getElementById("submitIncidentBtn");
const reportStatus = document.getElementById("reportStatus");

incidentForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  submitIncidentBtn.disabled = true;
  reportStatus.textContent = "Uploading incident report...";

  try {
    const file = incPhoto.files[0];
    const imageBase64 = await compressImageToBase64(file);

    await addDoc(collection(db, "incidents"), {
      title: document.getElementById("incTitle").value.trim(),
      category: document.getElementById("incCategory").value,
      description: document.getElementById("incDesc").value.trim(),
      latitude: incLat.value.trim(),
      longitude: incLng.value.trim(),
      imageUrl: imageBase64,
      userId: currentUser.uid,
      userEmail: currentUser.email,
      createdAt: serverTimestamp()
    });

    incidentForm.reset();
    photoPreview.classList.add("hidden");
    reportStatus.textContent = "Incident reported and published live!";
    
    // Switch back to All Incidents feed automatically
    setTimeout(() => {
      reportStatus.textContent = "";
      document.querySelector('[data-tab="feedTab"]').click();
    }, 1000);
  } catch (err) {
    reportStatus.textContent = "Error: " + err.message;
  } finally {
    submitIncidentBtn.disabled = false;
  }
});

// ==========================================
// 7. REAL-TIME FEED, FILTERING & NOTIFICATIONS (Features #2, #3, #4, #5, #8)
// ==========================================
const categoryFilter = document.getElementById("categoryFilter");
const incidentList = document.getElementById("incidentList");
const myIncidentList = document.getElementById("myIncidentList");

categoryFilter.addEventListener("change", renderIncidents);

function requestNotificationPermission() {
  if ("Notification" in window && Notification.permission === "default") {
    Notification.requestPermission();
  }
}

function triggerNewIncidentAlert(incident) {
  const message = `NEW ${incident.category.toUpperCase()} ALERT: ${incident.title}`;
  notifyBanner.textContent = message;
  notifyBanner.classList.remove("hidden");

  setTimeout(() => {
    notifyBanner.classList.add("hidden");
  }, 6000);

  if ("Notification" in window && Notification.permission === "granted") {
    new Notification("CitizenReport Alert", { body: message });
  }
}

function listenToIncidents() {
  const q = query(collection(db, "incidents"), orderBy("createdAt", "desc"));

  onSnapshot(q, (snapshot) => {
    if (initialLoadDone) {
      snapshot.docChanges().forEach((change) => {
        if (change.type === "added") {
          triggerNewIncidentAlert(change.doc.data());
        }
      });
    }

    allIncidents = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    initialLoadDone = true;
    renderIncidents();
  });
}

function createIncidentCard(item) {
  const timeText = item.createdAt?.toDate
    ? item.createdAt.toDate().toLocaleString()
    : "Just now";

  return `
    <div class="incident-card">
      <img src="${item.imageUrl}" alt="${item.title}">
      <div class="incident-body">
        <span class="badge">${item.category}</span>
        <h3>${item.title}</h3>
        <p>${item.description}</p>
        <div class="incident-meta">
          <strong>GPS:</strong> Lat ${item.latitude}, Lng ${item.longitude}<br>
          <strong>Reported by:</strong> ${item.userEmail} &bull; ${timeText}
        </div>
      </div>
    </div>
  `;
}

function renderIncidents() {
  const selectedCategory = categoryFilter.value;
  const filtered = selectedCategory === "All"
  ? allIncidents
  : allIncidents.filter((item) => item.category === selectedCategory);

incidentList.innerHTML = filtered.length
? filtered.map(createIncidentCard).join("")
: `<p class="muted center">No incidents found in this category.</p>`;

const myItems = allIncidents.filter((item) => item.userId === currentUser?.uid);
myIncidentList.innerHTML = myItems.length
? myItems.map(createIncidentCard).join("")
: `<p class="muted center">You haven't submitted any incidents yet.</p>`;
}

