const { execSync } = require('child_process');

function killPort(port) {
  try {
    const lines = execSync(`netstat -ano | findstr :${port}`).toString().trim().split('\n');
    const pids = new Set();
    for (const line of lines) {
      if (!line) continue;
      const parts = line.trim().split(/\s+/);
      const pid = parts[parts.length - 1];
      if (pid && pid !== '0') {
        pids.add(pid);
      }
    }
    
    for (const pid of pids) {
      console.log(`Killing PID ${pid} for port ${port}`);
      try {
        execSync(`taskkill /F /PID ${pid}`);
      } catch (e) {
        console.error(`Failed to kill ${pid}: ${e.message}`);
      }
    }
  } catch (e) {
    // Port not in use or error
  }
}

killPort(5000);
killPort(5173);
killPort(5174);
killPort(5175);
console.log('Done clearing ports');
