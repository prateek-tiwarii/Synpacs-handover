import express from "express";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from 'dotenv'
import cors from 'cors'
import { connectDB } from './config/db.js'
import morgan from 'morgan'
import hospitalRoutes from './routes/hospitalRoutes.js'
import doctorRoutes from './routes/doctorRoutes.js'
import authRoutes from './routes/authRoutes.js'
import patientRoutes from './routes/patientRoutes.js'
import userRoutes from './routes/userRoutes.js'
import casesRoutes from './routes/casesRoutes.js'
import seriesRoutes from './routes/seriesRoute.js'
import instancesRoutes from './routes/instancesRoute.js'
import reportRoutes from './routes/reportRoutes.js'
import exportRoutes from './routes/exportRoutes.js'
import publicViewerRoutes from './routes/publicViewerRoutes.js'
import automationRoutes from './routes/automationRoutes.js'
import presenceRoutes from './routes/presenceRoutes.js'
import performanceRoutes from './routes/performanceRoutes.js'
import notificationRoutes from './routes/notificationRoutes.js'
import { startPresenceReaper } from './jobs/presenceReaper.js'
import { initSocketServer } from './notifications/socket.js'
import { startNotificationWorker } from './notifications/worker.js'

dotenv.config()

connectDB()
const app = express();

app.use(express.json())
app.use(express.urlencoded({ extended: true }))
app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(morgan('dev'))

// Self-hosted report fonts (open, metric-compatible clones of the
// proprietary office fonts offered in the report editor). Lives in
// backend/fonts and is a direct child of backend/ in both src (tsx) and
// dist (node) layouts, so resolve relative to this file.
const fontsDir = path.resolve(fileURLToPath(import.meta.url), '../../fonts')
app.use('/fonts', express.static(fontsDir, {
    immutable: true,
    maxAge: '1y',
    setHeaders: (res) => {
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
    },
}))

app.get('/', (req, res) => {
    res.json({
        "health": "ok",
        "version": "1.1.0"
    })
})

app.use('/api/v1/hospital', hospitalRoutes)
app.use('/api/v1/doctor', doctorRoutes)
app.use('/api/v1/auth', authRoutes)
app.use('/api/v1/patient', patientRoutes)
app.use('/api/v1/user', userRoutes)
app.use('/api/v1/cases', casesRoutes)
app.use('/api/v1/series', seriesRoutes)
app.use('/api/v1/instances', instancesRoutes)
app.use('/api/v1/reports', reportRoutes)
app.use('/api/v1/export', exportRoutes)
app.use('/api/v1/public', publicViewerRoutes)
app.use('/api/v1/automation', automationRoutes)
app.use('/api/v1/presence', presenceRoutes)
app.use('/api/v1/performance', performanceRoutes)
app.use('/api/v1/notifications', notificationRoutes)


const PORT = process.env.PORT || 5000;

// Wrap Express in an http.Server so Socket.io can attach to the same port.
const httpServer = http.createServer(app);
initSocketServer(httpServer);

httpServer.listen(Number(PORT), '0.0.0.0', () => {
    console.log(`Server is running on port ${PORT}`)
    if (process.env.NODE_ENV !== 'test') {
        startPresenceReaper()
        // Run the notification worker in-process. For higher load, move this to its own
        // entrypoint (e.g. `node dist/notifications/worker.js`) and run multiple replicas.
        if (process.env.NOTIFICATIONS_DISABLED !== 'true') {
            try {
                startNotificationWorker()
            } catch (err) {
                console.error('[notifications] failed to start worker:', err)
            }
        }
    }
})
