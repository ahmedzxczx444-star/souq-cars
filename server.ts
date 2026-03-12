import express from "express";
import { createServer as createViteServer } from "vite";
import cors from "cors";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import { createServer } from "http";
import multer from "multer";
import fs from "fs";
import dotenv from "dotenv";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const db = new Database("automarket.db");

// Initialize Database
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE,
    password TEXT,
    name TEXT,
    role TEXT DEFAULT 'user',
    is_verified INTEGER DEFAULT 0,
    verification_token TEXT,
    reset_token TEXT,
    reset_token_expires DATETIME
  );

  CREATE TABLE IF NOT EXISTS dealers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    name TEXT,
    logo TEXT,
    description TEXT,
    location TEXT,
    phone TEXT,
    whatsapp_number TEXT,
    address TEXT,
    map_location_link TEXT,
    rating REAL,
    branches_count INTEGER DEFAULT 1,
    reviews_count INTEGER DEFAULT 0,
    is_luxury INTEGER DEFAULT 0,
    latitude REAL,
    longitude REAL,
    status TEXT DEFAULT 'pending',
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS cars (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dealer_id INTEGER,
    make TEXT,
    model TEXT,
    year INTEGER,
    price INTEGER,
    mileage INTEGER,
    location TEXT,
    fuel_type TEXT,
    transmission TEXT,
    description TEXT,
    images TEXT, -- JSON string array
    status TEXT DEFAULT 'available',
    views INTEGER DEFAULT 0,
    featured INTEGER DEFAULT 0,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (dealer_id) REFERENCES dealers(id)
  );

  CREATE TABLE IF NOT EXISTS reels (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dealer_id INTEGER NOT NULL,
    video_url TEXT NOT NULL,
    caption TEXT,
    car_id INTEGER,
    views INTEGER DEFAULT 0,
    likes INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (dealer_id) REFERENCES dealers(id),
    FOREIGN KEY (car_id) REFERENCES cars(id)
  );

  CREATE TABLE IF NOT EXISTS favorites (
    user_id INTEGER,
    car_id INTEGER,
    PRIMARY KEY (user_id, car_id),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (car_id) REFERENCES cars(id)
  );

  CREATE TABLE IF NOT EXISTS dealer_ratings (
    rating_id INTEGER PRIMARY KEY AUTOINCREMENT,
    dealer_id INTEGER,
    user_id INTEGER,
    rating_value INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(dealer_id, user_id),
    FOREIGN KEY (dealer_id) REFERENCES dealers(id),
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    car_id INTEGER,
    user_id INTEGER,
    dealer_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (car_id) REFERENCES cars(id),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (dealer_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER,
    sender_id INTEGER,
    message TEXT,
    is_read INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (conversation_id) REFERENCES conversations(id),
    FOREIGN KEY (sender_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS dealer_follows (
    user_id INTEGER,
    dealer_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, dealer_id),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (dealer_id) REFERENCES dealers(id)
  );

  CREATE TABLE IF NOT EXISTS activity_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT,
    user_id INTEGER,
    details TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS notifications (
    notification_id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    type TEXT,
    message TEXT,
    is_read INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );
`);

try {
  db.exec("ALTER TABLE users ADD COLUMN is_verified INTEGER DEFAULT 0");
} catch (e) {}
try {
  db.exec("ALTER TABLE users ADD COLUMN verification_token TEXT");
} catch (e) {}
try {
  db.exec("ALTER TABLE users ADD COLUMN reset_token TEXT");
} catch (e) {}
try {
  db.exec("ALTER TABLE users ADD COLUMN reset_token_expires DATETIME");
} catch (e) {}

try {
  db.exec("ALTER TABLE dealers ADD COLUMN latitude REAL");
} catch (e) {}
try {
  db.exec("ALTER TABLE dealers ADD COLUMN longitude REAL");
} catch (e) {}

// Migration: Add role column to users if it doesn't exist
try {
  db.exec("ALTER TABLE users ADD COLUMN role TEXT DEFAULT 'user'");
} catch (e) {}

try {
  db.exec("ALTER TABLE dealers ADD COLUMN status TEXT DEFAULT 'pending'");
} catch (e) {}

try {
  db.exec("ALTER TABLE reels ADD COLUMN dealer_id INTEGER");
} catch (e) {}
try {
  db.exec("ALTER TABLE reels ADD COLUMN views INTEGER DEFAULT 0");
} catch (e) {}
try {
  db.exec("ALTER TABLE reels ADD COLUMN created_at DATETIME DEFAULT CURRENT_TIMESTAMP");
} catch (e) {}

// Seed Data if empty
const dealerCount = db.prepare("SELECT COUNT(*) as count FROM dealers").get() as { count: number };
if (dealerCount.count === 0) {
  const insertUser = db.prepare("INSERT INTO users (email, password, name, role, is_verified) VALUES (?, ?, ?, ?, 1)");
  insertUser.run("admin@automarket.com", bcrypt.hashSync("admin123", 10), "Super Admin", "super_admin");
  
  const dealer1User = insertUser.run("dealer1@example.com", bcrypt.hashSync("password", 10), "Elite Motors", "dealer").lastInsertRowid;
  const dealer2User = insertUser.run("dealer2@example.com", bcrypt.hashSync("password", 10), "Speedway Autos", "dealer").lastInsertRowid;
  const dealer3User = insertUser.run("dealer3@example.com", bcrypt.hashSync("password", 10), "Royal Chariots", "dealer").lastInsertRowid;
  const dealer4User = insertUser.run("dealer4@example.com", bcrypt.hashSync("password", 10), "City Drive", "dealer").lastInsertRowid;

  const insertDealer = db.prepare("INSERT INTO dealers (user_id, name, logo, description, location, phone, rating, branches_count, reviews_count, is_luxury, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  insertDealer.run(dealer1User, "Elite Motors", "https://picsum.photos/seed/dealer1/200", "Luxury car specialists with over 20 years of experience.", "London, UK", "+44 20 7123 4567", 4.8, 3, 150, 1, 'active');
  insertDealer.run(dealer2User, "Speedway Autos", "https://picsum.photos/seed/dealer2/200", "We focus on performance and sports cars.", "Manchester, UK", "+44 161 987 6543", 4.5, 2, 85, 0, 'active');
  insertDealer.run(dealer3User, "Royal Chariots", "https://picsum.photos/seed/dealer3/200", "The finest luxury vehicles in the kingdom.", "London, UK", "+44 20 8888 9999", 4.9, 5, 320, 1, 'active');
  insertDealer.run(dealer4User, "City Drive", "https://picsum.photos/seed/dealer4/200", "Affordable city cars for everyone.", "Birmingham, UK", "+44 121 555 0000", 4.2, 8, 450, 0, 'active');

  const insertCar = db.prepare("INSERT INTO cars (dealer_id, make, model, year, price, mileage, location, fuel_type, transmission, description, images, featured) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  insertCar.run(1, "Porsche", "911 Carrera", 2023, 125000, 1200, "London, UK", "Petrol", "Automatic", "Stunning 911 in Gentian Blue. Full leather interior, sports exhaust, and premium sound system.", JSON.stringify(["https://picsum.photos/seed/car1/800/600", "https://picsum.photos/seed/car1b/800/600"]), 1);
  insertCar.run(1, "BMW", "M4 Competition", 2022, 78000, 5000, "London, UK", "Petrol", "Automatic", "Isle of Man Green with Kyalami Orange interior. Carbon fiber package.", JSON.stringify(["https://picsum.photos/seed/car2/800/600", "https://picsum.photos/seed/car2b/800/600"]), 0);
  insertCar.run(2, "Audi", "RS6 Avant", 2021, 95000, 15000, "Manchester, UK", "Petrol", "Automatic", "The ultimate family wagon. Nardo Grey, black optics, 22-inch wheels.", JSON.stringify(["https://picsum.photos/seed/car3/800/600", "https://picsum.photos/seed/car3b/800/600"]), 1);
  insertCar.run(2, "Tesla", "Model 3 Performance", 2023, 52000, 500, "Manchester, UK", "Electric", "Automatic", "Brand new Model 3. Full Self-Driving capability included.", JSON.stringify(["https://picsum.photos/seed/car4/800/600"]), 0);
  //insertCar.run(3, "Rolls-Royce", "Ghost", 2023, 350000, 100, "London, UK", "Petrol", "Automatic", "The pinnacle of luxury. Extended wheelbase, starlight headliner.", JSON.stringify(["https://picsum.photos/seed/car5/800/600"]));
  //insertCar.run(3, "Bentley", "Continental GT", 2022, 210000, 2000, "London, UK", "Petrol", "Automatic", "Mulliner specification, rotating display, diamond-in-diamond quilting.", JSON.stringify(["https://picsum.photos/seed/car6/800/600"]));
  insertCar.run(4, "Volkswagen", "Golf R", 2023, 45000, 1000, "Birmingham, UK", "Petrol", "Automatic", "Lapiz Blue, performance pack, akrapovic exhaust.", JSON.stringify(["https://picsum.photos/seed/car7/800/600"]));
  insertCar.run(4, "Ford", "Fiesta ST", 2022, 22000, 8000, "Birmingham, UK", "Petrol", "Manual", "Performance Green, recaro seats, limited slip differential.", JSON.stringify(["https://picsum.photos/seed/car8/800/600"]));

  const insertReel = db.prepare("INSERT INTO reels (dealer_id, car_id, video_url, caption) VALUES (?, ?, ?, ?)");
  insertReel.run(1, 1, "https://assets.mixkit.co/videos/preview/mixkit-fast-car-driving-on-a-highway-at-night-34505-large.mp4", "The roar of the flat-six! 🏎️");
  insertReel.run(2, 3, "https://assets.mixkit.co/videos/preview/mixkit-white-car-driving-on-a-winding-road-in-the-mountains-34504-large.mp4", "RS6 in its natural habitat. 🏔️");
}

async function startServer() {
  const app = express();
  const server = createServer(app);
  const wss = new WebSocketServer({ server });
  const PORT = 3000;
  const JWT_SECRET = process.env.JWT_SECRET || "super-secret-key";

  // Multer configuration for video uploads
  const uploadDir = path.join(process.cwd(), "uploads", "reels");
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }

  const storage = multer.diskStorage({
    destination: (req, file, cb) => {
      cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
      const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
      cb(null, "reel-" + uniqueSuffix + path.extname(file.originalname));
    },
  });

  const upload = multer({
    storage: storage,
    limits: {
      fileSize: 100 * 1024 * 1024, // 100MB
    },
    fileFilter: (req, file, cb) => {
      const allowedTypes = [".mp4", ".mov"];
      const ext = path.extname(file.originalname).toLowerCase();
      if (allowedTypes.includes(ext)) {
        cb(null, true);
      } else {
        cb(new Error("Only .mp4 and .mov formats are allowed"));
      }
    },
  });

  app.use(cors());
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  app.use("/uploads", express.static(path.join(process.cwd(), "uploads")));

  // Auth Middleware
  const authenticate = (req: any, res: any, next: any) => {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) return res.status(401).json({ error: "Unauthorized" });
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      req.user = decoded;
      next();
    } catch (e) {
      res.status(401).json({ error: "Invalid token" });
    }
  };

  const isAdmin = (req: any, res: any, next: any) => {
    if (req.user?.role !== 'super_admin') {
      return res.status(403).json({ error: "Access Denied. Admins only." });
    }
    next();
  };

  const logActivity = (action: string, userId: number, details: string) => {
    try {
      db.prepare("INSERT INTO activity_log (action, user_id, details) VALUES (?, ?, ?)").run(action, userId, details);
    } catch (e) {
      console.error("Failed to log activity:", e);
    }
  };

  const createNotification = (userId: number, type: string, message: string) => {
    try {
      db.prepare("INSERT INTO notifications (user_id, type, message) VALUES (?, ?, ?)").run(userId, type, message);
    } catch (e) {
      console.error("Failed to create notification:", e);
    }
  };

  // API Routes
  app.get("/api/cars", (req, res) => {
    const cars = db.prepare(`
      SELECT 
        cars.*, 
        dealers.name as dealer_name, 
        dealers.logo as dealer_logo, 
        dealers.location as dealer_location, 
        dealers.user_id as dealer_user_id,
        (SELECT COUNT(*) FROM favorites WHERE car_id = cars.id) as favorites_count
      FROM cars 
      JOIN dealers ON cars.dealer_id = dealers.id
      WHERE dealers.status = 'active'
      ORDER BY cars.featured DESC, cars.createdAt DESC, cars.views DESC
    `).all();
    res.json(cars.map((c: any) => ({ ...c, images: JSON.parse(c.images), featured: !!c.featured })));
  });

  app.get("/api/cars/:id", (req, res) => {
    // Increment views
    try {
      db.prepare("UPDATE cars SET views = views + 1 WHERE id = ?").run(req.params.id);
    } catch (e) {
      console.error("Failed to increment views:", e);
    }

    const car = db.prepare(`
      SELECT cars.*, dealers.name as dealer_name, dealers.logo as dealer_logo, dealers.location as dealer_location, dealers.phone as dealer_phone, dealers.whatsapp_number as dealer_whatsapp, dealers.user_id as dealer_user_id
      FROM cars 
      JOIN dealers ON cars.dealer_id = dealers.id
      WHERE cars.id = ?
    `).get(req.params.id) as any;
    if (!car) return res.status(404).json({ error: "Car not found" });
    res.json({ ...car, images: JSON.parse(car.images), featured: !!car.featured });
  });

  app.get("/api/dealers", (req, res) => {
    const { type } = req.query;
    
    if (type === "top") {
      // Ranking logic:
      // Score = (branches_count * 3) + (number_of_cars * 1) + (average_rating * 5) + (price_transparency_bonus)
      // Price transparency bonus: +10 if all cars have price > 0
      const dealers = db.prepare(`
        SELECT 
          d.*,
          (SELECT COUNT(*) FROM cars WHERE dealer_id = d.id) as car_count,
          (SELECT COUNT(*) FROM dealer_follows WHERE dealer_id = d.id) as followers_count,
          (SELECT AVG(rating_value) FROM dealer_ratings WHERE dealer_id = d.id) as avg_rating,
          (SELECT COUNT(*) FROM dealer_ratings WHERE dealer_id = d.id) as reviews_count,
          (
            (d.branches_count * 3) + 
            (SELECT COUNT(*) FROM cars WHERE dealer_id = d.id) + 
            (COALESCE((SELECT AVG(rating_value) FROM dealer_ratings WHERE dealer_id = d.id), 0) * 5) +
            (CASE WHEN (SELECT COUNT(*) FROM cars WHERE dealer_id = d.id AND (price IS NULL OR price = 0)) = 0 AND (SELECT COUNT(*) FROM cars WHERE dealer_id = d.id) > 0 THEN 10 ELSE 0 END)
          ) as score
        FROM dealers d
        WHERE d.status = 'active'
        ORDER BY score DESC
        LIMIT 6
      `).all();
      
      return res.json(dealers.map((d: any) => ({
        ...d,
        rating: d.avg_rating || d.rating || 0, // Fallback to legacy rating if no new ratings
        reviews_count: d.reviews_count || 0
      })));
    }

    let query = "SELECT *, (SELECT COUNT(*) FROM cars WHERE dealer_id = dealers.id) as car_count, (SELECT COUNT(*) FROM dealer_follows WHERE dealer_id = dealers.id) as followers_count FROM dealers WHERE status = 'active'";
    const params: any[] = [];

    if (type === "luxury") {
      query += " AND is_luxury = 1";
    }

    const dealers = db.prepare(query).all(...params);
    res.json(dealers.map((d: any) => ({
      ...d,
      rating: db.prepare("SELECT AVG(rating_value) as avg FROM dealer_ratings WHERE dealer_id = ?").get(d.id)?.avg || d.rating || 0,
      reviews_count: db.prepare("SELECT COUNT(*) as count FROM dealer_ratings WHERE dealer_id = ?").get(d.id)?.count || 0
    })));
  });

  app.get("/api/dealers/:id", (req, res) => {
    const dealer = db.prepare(`
      SELECT 
        d.*,
        (SELECT AVG(rating_value) FROM dealer_ratings WHERE dealer_id = d.id) as avg_rating,
        (SELECT COUNT(*) FROM dealer_ratings WHERE dealer_id = d.id) as reviews_count_new,
        (SELECT COUNT(*) FROM dealer_follows WHERE dealer_id = d.id) as followers_count
      FROM dealers d 
      WHERE d.id = ?
    `).get(req.params.id) as any;
    
    const cars = db.prepare("SELECT * FROM cars WHERE dealer_id = ?").all(req.params.id);
    if (!dealer) return res.status(404).json({ error: "Dealer not found" });
    
    res.json({ 
      ...dealer, 
      rating: dealer.avg_rating || dealer.rating || 0,
      reviews_count: dealer.reviews_count_new || 0,
      cars: cars.map((c: any) => ({ ...c, images: JSON.parse(c.images) })) 
    });
  });

  app.post("/api/dealers/:id/rate", authenticate, (req: any, res) => {
    const { rating } = req.body;
    const dealerId = req.params.id;
    const userId = req.user.id;

    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ error: "Invalid rating value" });
    }

    // Check if dealer is rating themselves
    const dealer = db.prepare("SELECT user_id FROM dealers WHERE id = ?").get(dealerId) as any;
    if (dealer && dealer.user_id === userId) {
      return res.status(403).json({ error: "Dealers cannot rate themselves" });
    }

    try {
      db.prepare(`
        INSERT INTO dealer_ratings (dealer_id, user_id, rating_value)
        VALUES (?, ?, ?)
        ON CONFLICT(dealer_id, user_id) DO UPDATE SET rating_value = excluded.rating_value
      `).run(dealerId, userId, rating);
      
      res.json({ success: true });
    } catch (e) {
      res.status(500).json({ error: "Failed to submit rating" });
    }
  });

  app.get("/api/dealer/profile", authenticate, (req: any, res) => {
    if (req.user.role !== 'dealer') return res.status(403).json({ error: "Only dealers can access this" });
    const dealer = db.prepare("SELECT * FROM dealers WHERE user_id = ?").get(req.user.id);
    res.json(dealer);
  });

  app.put("/api/dealer/profile", authenticate, (req: any, res) => {
    if (req.user.role !== 'dealer') return res.status(403).json({ error: "Only dealers can access this" });
    const { name, logo, description, location, phone, whatsapp_number, address, map_location_link, branches_count } = req.body;
    
    db.prepare(`
      UPDATE dealers 
      SET name = ?, logo = ?, description = ?, location = ?, phone = ?, whatsapp_number = ?, address = ?, map_location_link = ?, branches_count = ?
      WHERE user_id = ?
    `).run(name, logo, description, location, phone, whatsapp_number, address, map_location_link, branches_count || 1, req.user.id);
    
    res.json({ success: true });
  });

  // Favorites
  app.get("/api/favorites", authenticate, (req: any, res) => {
    const favorites = db.prepare(`
      SELECT cars.*, dealers.name as dealer_name
      FROM favorites
      JOIN cars ON favorites.car_id = cars.id
      JOIN dealers ON cars.dealer_id = dealers.id
      WHERE favorites.user_id = ?
    `).all(req.user.id);
    res.json(favorites.map((c: any) => ({ ...c, images: JSON.parse(c.images) })));
  });

  app.post("/api/favorites/:carId", authenticate, (req: any, res) => {
    try {
      db.prepare("INSERT INTO favorites (user_id, car_id) VALUES (?, ?)").run(req.user.id, req.params.carId);
      
      // Notify dealer
      const car = db.prepare("SELECT dealer_id, make, model FROM cars WHERE id = ?").get(req.params.carId) as any;
      if (car) {
        const dealer = db.prepare("SELECT user_id FROM dealers WHERE id = ?").get(car.dealer_id) as any;
        if (dealer && dealer.user_id !== req.user.id) {
          createNotification(dealer.user_id, "favorite", `قام مستخدم بإضافة سيارتك (${car.make} ${car.model}) إلى المفضلة`);
        }
      }
      
      res.json({ success: true });
    } catch (e) {
      db.prepare("DELETE FROM favorites WHERE user_id = ? AND car_id = ?").run(req.user.id, req.params.carId);
      res.json({ success: true, removed: true });
    }
  });

  // Auth Routes
  app.post("/api/auth/register", async (req, res) => {
    const { email, password, name, role, phone, whatsapp_number, branches_count, address, latitude, longitude, logo } = req.body;
    const hashedPassword = await bcrypt.hash(password, 10);
    const verificationToken = jwt.sign({ email }, JWT_SECRET, { expiresIn: '24h' });

    try {
      const result = db.prepare("INSERT INTO users (email, password, name, role, verification_token, is_verified) VALUES (?, ?, ?, ?, ?, ?)").run(
        email, 
        hashedPassword, 
        name, 
        role || 'user', 
        verificationToken,
        role === 'dealer' ? 0 : 1 // Auto-verify normal users for now, dealers must verify
      );
      const userId = result.lastInsertRowid;
      
      if (role === 'dealer') {
        db.prepare(`
          INSERT INTO dealers (user_id, name, logo, phone, whatsapp_number, branches_count, address, latitude, longitude, rating) 
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          userId, 
          name, 
          logo || `https://picsum.photos/seed/${userId}/200`, 
          phone || '', 
          whatsapp_number || '', 
          branches_count || 1, 
          address || '', 
          latitude || null, 
          longitude || null, 
          5.0
        );

        console.log(`[EMAIL SIMULATION] Verification email sent to ${email}. Token: ${verificationToken}`);
        console.log(`[VERIFY LINK] http://localhost:3000/api/auth/verify/${verificationToken}`);
      }

      const token = jwt.sign({ id: userId, email, name, role: role || 'user' }, JWT_SECRET);
      res.json({ 
        token, 
        user: { id: userId, email, name, role: role || 'user' },
        requiresVerification: role === 'dealer'
      });
    } catch (e) {
      console.error("Registration error:", e);
      res.status(400).json({ error: "Email already exists" });
    }
  });

  app.get("/api/auth/verify/:token", (req, res) => {
    const { token } = req.params;
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as any;
      const result = db.prepare("UPDATE users SET is_verified = 1, verification_token = NULL WHERE verification_token = ?").run(token);
      
      if (result.changes === 0) {
        return res.send("<h1>رابط التحقق غير صالح أو منتهي الصلاحية</h1>");
      }

      res.send(`
        <div style="text-align: center; padding: 50px; font-family: sans-serif;">
          <h1 style="color: #10b981;">تم التحقق من البريد الإلكتروني بنجاح!</h1>
          <p>يمكنك الآن تسجيل الدخول إلى حسابك.</p>
          <a href="/" style="display: inline-block; padding: 12px 24px; background: #000; color: #fff; text-decoration: none; border-radius: 12px; margin-top: 20px;">العودة للتطبيق</a>
        </div>
      `);
    } catch (e) {
      res.send("<h1>رابط التحقق غير صالح أو منتهي الصلاحية</h1>");
    }
  });

  app.post("/api/auth/forgot-password", async (req, res) => {
    const { email } = req.body;
    const user = db.prepare("SELECT id FROM users WHERE email = ?").get(email) as any;
    
    if (!user) {
      return res.json({ success: true }); // Don't reveal if user exists
    }

    const resetToken = jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: '1h' });
    const expires = new Date(Date.now() + 3600000).toISOString();

    db.prepare("UPDATE users SET reset_token = ?, reset_token_expires = ? WHERE id = ?").run(resetToken, expires, user.id);

    console.log(`[EMAIL SIMULATION] Password reset email sent to ${email}. Token: ${resetToken}`);
    
    res.json({ success: true });
  });

  app.post("/api/auth/reset-password", async (req, res) => {
    const { token, password } = req.body;
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as any;
      const user = db.prepare("SELECT * FROM users WHERE id = ? AND reset_token = ?").get(decoded.id, token) as any;

      if (!user || new Date(user.reset_token_expires) < new Date()) {
        return res.status(400).json({ error: "رابط إعادة التعيين غير صالح أو منتهي الصلاحية" });
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      db.prepare("UPDATE users SET password = ?, reset_token = NULL, reset_token_expires = NULL WHERE id = ?").run(hashedPassword, user.id);

      res.json({ success: true });
    } catch (e) {
      res.status(400).json({ error: "رابط إعادة التعيين غير صالح أو منتهي الصلاحية" });
    }
  });

  app.post("/api/auth/login", async (req, res) => {
    const { email, password } = req.body;
    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email) as any;
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ error: "البريد الإلكتروني أو كلمة المرور غير صحيحة" });
    }
    
    if (user.role === 'dealer' && !user.is_verified) {
      return res.status(403).json({ error: "يرجى التحقق من بريدك الإلكتروني أولاً" });
    }
    
    let dealerId = null;
    if (user.role === 'dealer') {
      const dealer = db.prepare("SELECT id FROM dealers WHERE user_id = ?").get(user.id) as any;
      dealerId = dealer?.id;
    }

    const token = jwt.sign({ id: user.id, email: user.email, name: user.name, role: user.role, dealerId }, JWT_SECRET);
    res.json({ token, user: { id: user.id, email: user.email, name: user.name, role: user.role, dealerId } });
  });

  // Notifications API
  app.get("/api/notifications", authenticate, (req: any, res) => {
    const notifications = db.prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC").all(req.user.id);
    res.json(notifications);
  });

  app.put("/api/notifications/:id/read", authenticate, (req: any, res) => {
    db.prepare("UPDATE notifications SET is_read = 1 WHERE notification_id = ? AND user_id = ?").run(req.params.id, req.user.id);
    res.json({ success: true });
  });

  // Privacy & Security API
  app.post("/api/auth/change-password", authenticate, async (req: any, res) => {
    const { currentPassword, newPassword } = req.body;
    const user = db.prepare("SELECT password FROM users WHERE id = ?").get(req.user.id) as any;
    
    if (!user || !(await bcrypt.compare(currentPassword, user.password))) {
      return res.status(400).json({ error: "كلمة المرور الحالية غير صحيحة" });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    db.prepare("UPDATE users SET password = ? WHERE id = ?").run(hashedPassword, req.user.id);
    
    logActivity("Password changed", req.user.id, "User changed their password");
    res.json({ success: true });
  });

  app.post("/api/auth/logout-all", authenticate, (req: any, res) => {
    logActivity("Logout from all devices", req.user.id, "User requested logout from all devices");
    res.json({ success: true });
  });

  app.get("/api/auth/me", authenticate, (req: any, res) => {
    const user = db.prepare("SELECT id, email, name, role FROM users WHERE id = ?").get(req.user.id) as any;
    const dealer = db.prepare("SELECT phone FROM dealers WHERE user_id = ?").get(req.user.id) as any;
    res.json({ ...user, phone: dealer?.phone || "" });
  });

  // Car Management
  app.post("/api/cars", authenticate, (req: any, res) => {
    if (req.user.role !== 'dealer') return res.status(403).json({ error: "Only dealers can add cars" });
    
    const dealer = db.prepare("SELECT id, status FROM dealers WHERE user_id = ?").get(req.user.id) as any;
    if (!dealer) return res.status(404).json({ error: "Dealer profile not found" });
    if (dealer.status !== 'active') return res.status(403).json({ error: "Your account is pending approval" });

    const { make, model, year, price, mileage, location, fuel_type, transmission, description, images, video_url, status } = req.body;
    
    // Featured logic: luxury brands or price >= 5,000,000
    const luxuryBrands = ["porsche", "ferrari", "lamborghini", "rolls-royce", "bentley", "aston martin", "mclaren", "maserati", "bugatti", "maybach"];
    const isLuxuryBrand = luxuryBrands.includes(make.toLowerCase());
    const isHighPrice = parseInt(price) >= 5000000;
    const isFeatured = isLuxuryBrand || isHighPrice ? 1 : 0;

    const result = db.prepare(`
      INSERT INTO cars (dealer_id, make, model, year, price, mileage, location, fuel_type, transmission, description, images, status, featured)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(dealer.id, make, model, year, price, mileage, location, fuel_type || 'Petrol', transmission || 'Automatic', description, JSON.stringify(images || []), status || 'available', isFeatured);

    logActivity("Dealer added car", req.user.id, `Dealer ${dealer.id} added ${make} ${model}`);

    if (video_url) {
      db.prepare("INSERT INTO reels (car_id, video_url, caption) VALUES (?, ?, ?)").run(result.lastInsertRowid, video_url, `${make} ${model}`);
    }

    res.json({ success: true, id: result.lastInsertRowid });
  });

  app.get("/api/dealer/cars", authenticate, (req: any, res) => {
    if (req.user.role !== 'dealer') return res.status(403).json({ error: "Only dealers can access this" });
    
    const dealer = db.prepare("SELECT id FROM dealers WHERE user_id = ?").get(req.user.id) as any;
    if (!dealer) return res.status(404).json({ error: "Dealer profile not found" });

    const cars = db.prepare("SELECT * FROM cars WHERE dealer_id = ? ORDER BY id DESC").all(dealer.id);
    res.json(cars.map((c: any) => ({ ...c, images: JSON.parse(c.images), featured: !!c.featured })));
  });

  // Dealer Statistics
  app.get("/api/dealer/stats", authenticate, (req: any, res) => {
    if (req.user.role !== 'dealer') return res.status(403).json({ error: "Only dealers can access this" });
    
    const dealer = db.prepare("SELECT id FROM dealers WHERE user_id = ?").get(req.user.id) as any;
    if (!dealer) return res.status(404).json({ error: "Dealer profile not found" });

    const totalCars = db.prepare("SELECT COUNT(*) as count FROM cars WHERE dealer_id = ?").get(dealer.id) as any;
    const totalFollowers = db.prepare("SELECT COUNT(*) as count FROM dealer_follows WHERE dealer_id = ?").get(dealer.id) as any;
    
    // Sum of likes from reels associated with this dealer's cars
    const totalLikes = db.prepare(`
      SELECT SUM(reels.likes) as count 
      FROM reels 
      JOIN cars ON reels.car_id = cars.id 
      WHERE cars.dealer_id = ?
    `).get(dealer.id) as any;

    res.json({
      totalCars: totalCars.count || 0,
      totalFollowers: totalFollowers.count || 0,
      totalLikes: totalLikes.count || 0
    });
  });

  // Follow Dealer
  app.post("/api/dealers/:id/follow", authenticate, (req: any, res) => {
    const dealerId = req.params.id;
    const userId = req.user.id;

    const existing = db.prepare("SELECT * FROM dealer_follows WHERE user_id = ? AND dealer_id = ?").get(userId, dealerId);

    if (existing) {
      db.prepare("DELETE FROM dealer_follows WHERE user_id = ? AND dealer_id = ?").run(userId, dealerId);
      res.json({ followed: false });
    } else {
      db.prepare("INSERT INTO dealer_follows (user_id, dealer_id) VALUES (?, ?)").run(userId, dealerId);
      
      // Notify dealer
      const dealer = db.prepare("SELECT user_id FROM dealers WHERE id = ?").get(dealerId) as any;
      if (dealer && dealer.user_id !== userId) {
        createNotification(dealer.user_id, "follow", "قام مستخدم بمتابعة معرضك");
      }
      
      logActivity("User followed dealer", userId, `User ${userId} followed dealer ${dealerId}`);
      res.json({ followed: true });
    }
  });

  app.get("/api/dealers/:id/follow-status", authenticate, (req: any, res) => {
    const dealerId = req.params.id;
    const userId = req.user.id;
    const existing = db.prepare("SELECT * FROM dealer_follows WHERE user_id = ? AND dealer_id = ?").get(userId, dealerId);
    res.json({ followed: !!existing });
  });

  app.put("/api/cars/:id", authenticate, (req: any, res) => {
    if (req.user.role !== 'dealer') return res.status(403).json({ error: "Only dealers can edit cars" });
    
    const dealer = db.prepare("SELECT id FROM dealers WHERE user_id = ?").get(req.user.id) as any;
    const car = db.prepare("SELECT dealer_id FROM cars WHERE id = ?").get(req.params.id) as any;
    
    if (!car) return res.status(404).json({ error: "Car not found" });
    if (car.dealer_id !== dealer.id) return res.status(403).json({ error: "Unauthorized to edit this car" });

    const { make, model, year, price, mileage, location, fuel_type, transmission, description, images, status } = req.body;
    
    // Featured logic: luxury brands or price >= 5,000,000
    const luxuryBrands = ["porsche", "ferrari", "lamborghini", "rolls-royce", "bentley", "aston martin", "mclaren", "maserati", "bugatti", "maybach"];
    const isLuxuryBrand = luxuryBrands.includes(make.toLowerCase());
    const isHighPrice = parseInt(price) >= 5000000;
    const isFeatured = isLuxuryBrand || isHighPrice ? 1 : 0;

    db.prepare(`
      UPDATE cars 
      SET make = ?, model = ?, year = ?, price = ?, mileage = ?, location = ?, fuel_type = ?, transmission = ?, description = ?, images = ?, status = ?, featured = ?
      WHERE id = ?
    `).run(make, model, year, price, mileage, location, fuel_type, transmission, description, JSON.stringify(images), status || 'available', isFeatured, req.params.id);

    res.json({ success: true });
  });

  app.delete("/api/cars/:id", authenticate, (req: any, res) => {
    console.log(`[DELETE] Attempting to delete car ID: ${req.params.id} by user: ${req.user.id}`);
    if (req.user.role !== 'dealer') return res.status(403).json({ error: "Only dealers can delete cars" });
    
    const dealer = db.prepare("SELECT id FROM dealers WHERE user_id = ?").get(req.user.id) as any;
    if (!dealer) {
      console.log(`[DELETE] Dealer profile not found for user: ${req.user.id}`);
      return res.status(404).json({ error: "Dealer profile not found" });
    }

    const car = db.prepare("SELECT dealer_id FROM cars WHERE id = ?").get(req.params.id) as any;
    if (!car) {
      console.log(`[DELETE] Car not found: ${req.params.id}`);
      return res.status(404).json({ error: "Car not found" });
    }
    
    if (car.dealer_id !== dealer.id) {
      console.log(`[DELETE] Unauthorized delete attempt. Car dealer: ${car.dealer_id}, Request dealer: ${dealer.id}`);
      return res.status(403).json({ error: "Unauthorized to delete this car" });
    }

    try {
      db.prepare("DELETE FROM favorites WHERE car_id = ?").run(req.params.id);
      db.prepare("DELETE FROM reels WHERE car_id = ?").run(req.params.id);
      db.prepare("DELETE FROM cars WHERE id = ?").run(req.params.id);
      console.log(`[DELETE] Successfully deleted car: ${req.params.id}`);
      res.json({ success: true });
    } catch (e) {
      console.error("[DELETE] Error deleting car:", e);
      res.status(500).json({ error: "Failed to delete car" });
    }
  });

  // Admin Routes
  app.get("/api/admin/stats", authenticate, isAdmin, (req, res) => {
    const totalCars = db.prepare("SELECT COUNT(*) as count FROM cars").get() as any;
    const totalDealers = db.prepare("SELECT COUNT(*) as count FROM dealers").get() as any;
    const totalUsers = db.prepare("SELECT COUNT(*) as count FROM users").get() as any;
    res.json({
      totalCars: totalCars.count,
      totalDealers: totalDealers.count,
      totalUsers: totalUsers.count
    });
  });

  app.get("/api/admin/cars", authenticate, isAdmin, (req, res) => {
    const cars = db.prepare(`
      SELECT cars.*, dealers.name as dealer_name 
      FROM cars 
      JOIN dealers ON cars.dealer_id = dealers.id
      ORDER BY cars.createdAt DESC
    `).all();
    res.json(cars.map((c: any) => ({ ...c, images: JSON.parse(c.images) })));
  });

  app.delete("/api/admin/cars/:id", authenticate, isAdmin, (req: any, res) => {
    const car = db.prepare("SELECT make, model FROM cars WHERE id = ?").get(req.params.id) as any;
    if (car) {
      db.prepare("DELETE FROM favorites WHERE car_id = ?").run(req.params.id);
      db.prepare("DELETE FROM reels WHERE car_id = ?").run(req.params.id);
      db.prepare("DELETE FROM cars WHERE id = ?").run(req.params.id);
      logActivity("Admin deleted car", req.user.id, `Admin deleted car: ${car.make} ${car.model} (ID: ${req.params.id})`);
      res.json({ success: true });
    } else {
      res.status(404).json({ error: "Car not found" });
    }
  });

  app.put("/api/admin/cars/:id/hide", authenticate, isAdmin, (req: any, res) => {
    db.prepare("UPDATE cars SET status = 'hidden' WHERE id = ?").run(req.params.id);
    logActivity("Admin hid car", req.user.id, `Admin hid car ID: ${req.params.id}`);
    res.json({ success: true });
  });

  app.get("/api/admin/dealers", authenticate, isAdmin, (req, res) => {
    const { status } = req.query;
    let query = `
      SELECT d.*, u.email, (SELECT COUNT(*) FROM cars WHERE dealer_id = d.id) as car_count
      FROM dealers d
      JOIN users u ON d.user_id = u.id
    `;
    const params: any[] = [];
    
    if (status) {
      query += " WHERE d.status = ?";
      params.push(status);
    }

    const dealers = db.prepare(query).all(...params);
    res.json(dealers);
  });

  app.put("/api/admin/dealers/:id/approve", authenticate, isAdmin, (req: any, res) => {
    const dealer = db.prepare("SELECT name, user_id FROM dealers WHERE id = ?").get(req.params.id) as any;
    if (dealer) {
      db.prepare("UPDATE dealers SET status = 'active' WHERE id = ?").run(req.params.id);
      db.prepare("UPDATE users SET is_verified = 1 WHERE id = ?").run(dealer.user_id);
      logActivity("Admin approved dealer", req.user.id, `Admin approved dealer: ${dealer.name} (ID: ${req.params.id})`);
      createNotification(dealer.user_id, "approval", "تمت الموافقة على حساب المعرض الخاص بك بنجاح!");
      res.json({ success: true });
    } else {
      res.status(404).json({ error: "Dealer not found" });
    }
  });

  app.put("/api/admin/dealers/:id/reject", authenticate, isAdmin, (req: any, res) => {
    const dealer = db.prepare("SELECT name, user_id FROM dealers WHERE id = ?").get(req.params.id) as any;
    if (dealer) {
      db.prepare("UPDATE dealers SET status = 'rejected' WHERE id = ?").run(req.params.id);
      logActivity("Admin rejected dealer", req.user.id, `Admin rejected dealer: ${dealer.name} (ID: ${req.params.id})`);
      res.json({ success: true });
    } else {
      res.status(404).json({ error: "Dealer not found" });
    }
  });

  app.put("/api/admin/dealers/:id/suspend", authenticate, isAdmin, (req: any, res) => {
    const dealer = db.prepare("SELECT name, user_id FROM dealers WHERE id = ?").get(req.params.id) as any;
    if (dealer) {
      db.prepare("UPDATE users SET is_verified = 0 WHERE id = ?").run(dealer.user_id);
      logActivity("Admin suspended dealer", req.user.id, `Admin suspended dealer: ${dealer.name} (ID: ${req.params.id})`);
      res.json({ success: true });
    } else {
      res.status(404).json({ error: "Dealer not found" });
    }
  });

  app.delete("/api/admin/dealers/:id", authenticate, isAdmin, (req: any, res) => {
    const dealer = db.prepare("SELECT name, user_id FROM dealers WHERE id = ?").get(req.params.id) as any;
    if (dealer) {
      db.prepare("DELETE FROM dealer_follows WHERE dealer_id = ?").run(req.params.id);
      db.prepare("DELETE FROM cars WHERE dealer_id = ?").run(req.params.id);
      db.prepare("DELETE FROM dealers WHERE id = ?").run(req.params.id);
      db.prepare("DELETE FROM users WHERE id = ?").run(dealer.user_id);
      logActivity("Admin deleted dealer", req.user.id, `Admin deleted dealer: ${dealer.name} (ID: ${req.params.id})`);
      res.json({ success: true });
    } else {
      res.status(404).json({ error: "Dealer not found" });
    }
  });

  app.get("/api/admin/users", authenticate, isAdmin, (req, res) => {
    const users = db.prepare("SELECT id, name, email, role, is_verified FROM users").all();
    res.json(users);
  });

  app.put("/api/admin/users/:id/ban", authenticate, isAdmin, (req: any, res) => {
    db.prepare("UPDATE users SET is_verified = -1 WHERE id = ?").run(req.params.id);
    logActivity("Admin banned user", req.user.id, `Admin banned user ID: ${req.params.id}`);
    res.json({ success: true });
  });

  app.delete("/api/admin/users/:id", authenticate, isAdmin, (req: any, res) => {
    db.prepare("DELETE FROM users WHERE id = ?").run(req.params.id);
    logActivity("Admin deleted user", req.user.id, `Admin deleted user ID: ${req.params.id}`);
    res.json({ success: true });
  });

  app.get("/api/admin/activity", authenticate, isAdmin, (req, res) => {
    const activity = db.prepare(`
      SELECT activity_log.*, users.name as user_name
      FROM activity_log
      LEFT JOIN users ON activity_log.user_id = users.id
      ORDER BY activity_log.created_at DESC
    `).all();
    res.json(activity);
  });

  // Reels API
  app.post("/api/reels/upload", authenticate, (req: any, res) => {
    upload.single("video")(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        return res.status(400).json({ error: `Multer error: ${err.message}` });
      } else if (err) {
        return res.status(400).json({ error: err.message });
      }

      if (req.user.role !== 'dealer') return res.status(403).json({ error: "Only dealers can upload reels" });
      if (!req.file) return res.status(400).json({ error: "No video file uploaded" });
      
      const videoUrl = `/uploads/reels/${req.file.filename}`;
      res.json({ video_url: videoUrl });
    });
  });

  app.get("/api/reels", (req, res) => {
    const reels = db.prepare(`
      SELECT r.*, d.name as dealer_name, d.logo as dealer_logo, c.make, c.model
      FROM reels r
      JOIN dealers d ON r.dealer_id = d.id
      LEFT JOIN cars c ON r.car_id = c.id
      WHERE d.status = 'active'
      ORDER BY r.created_at DESC
    `).all();
    res.json(reels);
  });

  app.post("/api/reels", authenticate, (req: any, res) => {
    if (req.user.role !== 'dealer') return res.status(403).json({ error: "Only dealers can upload reels" });
    
    const dealer = db.prepare("SELECT id, status FROM dealers WHERE user_id = ?").get(req.user.id) as any;
    if (!dealer) return res.status(404).json({ error: "Dealer profile not found" });
    if (dealer.status !== 'active') return res.status(403).json({ error: "Your account is pending approval" });

    const { video_url, caption, car_id } = req.body;
    
    const result = db.prepare(`
      INSERT INTO reels (dealer_id, video_url, caption, car_id)
      VALUES (?, ?, ?, ?)
    `).run(dealer.id, video_url, caption, car_id || null);

    res.json({ id: result.lastInsertRowid });
  });

  app.post("/api/reels/:id/view", (req, res) => {
    db.prepare("UPDATE reels SET views = views + 1 WHERE id = ?").run(req.params.id);
    res.json({ success: true });
  });

  app.post("/api/reels/:id/like", authenticate, (req, res) => {
    db.prepare("UPDATE reels SET likes = likes + 1 WHERE id = ?").run(req.params.id);
    res.json({ success: true });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
