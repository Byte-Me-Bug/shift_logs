import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import shiftRoutes from './routes/shiftRoutes.js';

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

app.use('/api', shiftRoutes);

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
