import express from 'express';
import cors from 'cors';
import path from 'path';
import apiRouter from '@src/routes/index';
import passportAuth from '@src/passport/passport';

const app = express();

app.use(passportAuth.passport.initialize());

app.use(
  cors({
    origin: true,
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'X-Authorization',
      'x-authorization',
    ],
    exposedHeaders: ['Authorization', 'X-Authorization'],
  })
);

app.use(
  express.json({
    limit: '15mb',
    verify: (req, _res, buf) => {
      (req as unknown as { rawBody?: Buffer }).rawBody = buf;
    },
  }),
);
app.use(express.urlencoded({ limit: '15mb', extended: true }));

// Serve uploaded files
const uploadsDir = path.join(__dirname, '..', 'uploads');
app.use('/uploads', express.static(uploadsDir));

app.use('/api', apiRouter);

app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'Server running',
  });
});

export default app;
