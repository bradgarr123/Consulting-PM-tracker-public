#!/bin/bash

# Auth Store
cat > src/store/authStore.ts << 'EOF'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface User { id: string; email: string; firstName: string; lastName: string; role: string }
interface AuthState {
  user: User | null
  token: string | null
  setAuth: (user: User, token: string) => void
  logout: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      token: null,
      setAuth: (user, token) => set({ user, token }),
      logout: () => set({ user: null, token: null }),
    }),
    { name: 'auth-storage' }
  )
)
EOF

# API Client
cat > src/api/client.ts << 'EOF'
import axios from 'axios'
import { useAuthStore } from '../store/authStore'

const api = axios.create({ baseURL: '/api/v1' })
api.interceptors.request.use(config => {
  const token = useAuthStore.getState().token
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})
api.interceptors.response.use(
  res => res,
  err => {
    if (err.response?.status === 401) useAuthStore.getState().logout()
    return Promise.reject(err)
  }
)
export default api
EOF

# Pages
cat > src/pages/LoginPage.tsx << 'EOF'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Box, Card, TextField, Button, Typography, Alert } from '@mui/material'
import { useAuthStore } from '../store/authStore'
import api from '../api/client'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()
  const setAuth = useAuthStore(state => state.setAuth)

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const { data } = await api.post('/auth/login', { email, password })
      setAuth(data.data.user, data.data.tokens.accessToken)
      navigate('/dashboard')
    } catch (err: any) {
      setError(err.response?.data?.error?.message || 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', bgcolor: '#f5f5f5' }}>
      <Card sx={{ p: 4, maxWidth: 400, width: '100%' }}>
        <Typography variant="h4" mb={3}>ConsultPM Login</Typography>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <form onSubmit={handleLogin}>
          <TextField fullWidth label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} margin="normal" required />
          <TextField fullWidth label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} margin="normal" required />
          <Button fullWidth variant="contained" type="submit" disabled={loading} sx={{ mt: 2 }}>
            {loading ? 'Logging in...' : 'Login'}
          </Button>
        </form>
      </Card>
    </Box>
  )
}
EOF

cat > src/pages/DashboardPage.tsx << 'EOF'
import { useQuery } from '@tanstack/react-query'
import { Box, Grid, Card, CardContent, Typography, Chip } from '@mui/material'
import api from '../api/client'

export default function DashboardPage() {
  const { data: projects } = useQuery({
    queryKey: ['projects'],
    queryFn: async () => {
      const res = await api.get('/projects')
      return res.data.data
    },
  })

  const healthColors = { green: 'success', yellow: 'warning', red: 'error' } as const
  const red = projects?.filter((p: any) => p.healthStatus === 'red').length || 0
  const yellow = projects?.filter((p: any) => p.healthStatus === 'yellow').length || 0
  const green = projects?.filter((p: any) => p.healthStatus === 'green').length || 0

  return (
    <Box>
      <Typography variant="h4" mb={3}>Dashboard</Typography>
      <Grid container spacing={3}>
        <Grid item xs={12} md={4}>
          <Card>
            <CardContent>
              <Typography color="textSecondary">Total Projects</Typography>
              <Typography variant="h3">{projects?.length || 0}</Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={4}>
          <Card>
            <CardContent>
              <Typography color="textSecondary">Health Status</Typography>
              <Box mt={2} display="flex" gap={1}>
                <Chip label={`${green} Green`} color="success" size="small" />
                <Chip label={`${yellow} Yellow`} color="warning" size="small" />
                <Chip label={`${red} Red`} color="error" size="small" />
              </Box>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12}>
          <Card>
            <CardContent>
              <Typography variant="h6" mb={2}>Recent Projects</Typography>
              {projects?.slice(0, 5).map((project: any) => (
                <Box key={project.id} mb={2} p={2} bgcolor="#f5f5f5" borderRadius={1}>
                  <Box display="flex" justifyContent="space-between" alignItems="center">
                    <Typography variant="body1">{project.name}</Typography>
                    <Chip label={project.healthStatus} color={healthColors[project.healthStatus as keyof typeof healthColors]} size="small" />
                  </Box>
                </Box>
              ))}
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  )
}
EOF

cat > src/pages/ProjectsPage.tsx << 'EOF'
import { useQuery } from '@tanstack/react-query'
import { Box, Typography, Grid, Card, CardContent, CardActions, Button, Chip } from '@mui/material'
import { useNavigate } from 'react-router-dom'
import api from '../api/client'

export default function ProjectsPage() {
  const navigate = useNavigate()
  const { data: projects, isLoading } = useQuery({
    queryKey: ['projects'],
    queryFn: async () => {
      const res = await api.get('/projects')
      return res.data.data
    },
  })

  const healthColors = { green: 'success', yellow: 'warning', red: 'error' } as const

  if (isLoading) return <Typography>Loading...</Typography>

  return (
    <Box>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
        <Typography variant="h4">Projects</Typography>
        <Button variant="contained">New Project</Button>
      </Box>
      <Grid container spacing={3}>
        {projects?.map((project: any) => (
          <Grid item xs={12} md={6} lg={4} key={project.id}>
            <Card>
              <CardContent>
                <Box display="flex" justifyContent="space-between" alignItems="center" mb={2}>
                  <Typography variant="h6">{project.name}</Typography>
                  <Chip label={project.healthStatus} color={healthColors[project.healthStatus as keyof typeof healthColors]} size="small" />
                </Box>
                <Typography color="textSecondary" variant="body2" mb={1}>{project.description || 'No description'}</Typography>
                <Typography variant="caption">Status: {project.status}</Typography>
              </CardContent>
              <CardActions>
                <Button size="small" onClick={() => navigate(`/projects/${project.id}`)}>View Details</Button>
              </CardActions>
            </Card>
          </Grid>
        ))}
      </Grid>
    </Box>
  )
}
EOF

cat > src/pages/ProjectDetailPage.tsx << 'EOF'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Box, Typography, Card, CardContent, Chip, Grid } from '@mui/material'
import api from '../api/client'

export default function ProjectDetailPage() {
  const { id } = useParams()
  const { data: project } = useQuery({
    queryKey: ['project', id],
    queryFn: async () => {
      const res = await api.get(`/projects/${id}`)
      return res.data.data
    },
  })

  if (!project) return <Typography>Loading...</Typography>

  return (
    <Box>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
        <Typography variant="h4">{project.name}</Typography>
        <Chip label={project.healthStatus} color={project.healthStatus === 'green' ? 'success' : project.healthStatus === 'yellow' ? 'warning' : 'error'} />
      </Box>
      <Grid container spacing={3}>
        <Grid item xs={12}>
          <Card>
            <CardContent>
              <Typography variant="h6" mb={2}>Project Overview</Typography>
              <Typography>Client: {project.client?.name}</Typography>
              <Typography>Status: {project.status}</Typography>
              <Typography>Start Date: {project.startDate ? new Date(project.startDate).toLocaleDateString() : 'N/A'}</Typography>
              <Typography>Target End: {project.targetEndDate ? new Date(project.targetEndDate).toLocaleDateString() : 'N/A'}</Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  )
}
EOF

cat > src/pages/TasksPage.tsx << 'EOF'
import { Box, Typography } from '@mui/material'
export default function TasksPage() {
  return <Box><Typography variant="h4">Tasks</Typography><Typography mt={2}>Task management interface coming soon...</Typography></Box>
}
EOF

cat > src/pages/DocumentsPage.tsx << 'EOF'
import { Box, Typography } from '@mui/material'
export default function DocumentsPage() {
  return <Box><Typography variant="h4">Documents</Typography><Typography mt={2}>Document management interface coming soon...</Typography></Box>
}
EOF

cat > src/pages/NotificationsPage.tsx << 'EOF'
import { Box, Typography } from '@mui/material'
export default function NotificationsPage() {
  return <Box><Typography variant="h4">Notifications</Typography><Typography mt={2}>Notification center coming soon...</Typography></Box>
}
EOF

# Layout
cat > src/components/layout/Layout.tsx << 'EOF'
import { Outlet, useNavigate } from 'react-router-dom'
import { Box, AppBar, Toolbar, Typography, Drawer, List, ListItemButton, ListItemIcon, ListItemText, IconButton, Avatar, Menu, MenuItem } from '@mui/material'
import { Dashboard, Folder, Assignment, Description, Notifications, ExitToApp } from '@mui/icons-material'
import { useState } from 'react'
import { useAuthStore } from '../../store/authStore'

const drawerWidth = 240

export default function Layout() {
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null)
  const navigate = useNavigate()
  const { user, logout } = useAuthStore()

  const menuItems = [
    { text: 'Dashboard', icon: <Dashboard />, path: '/dashboard' },
    { text: 'Projects', icon: <Folder />, path: '/projects' },
    { text: 'Tasks', icon: <Assignment />, path: '/tasks' },
    { text: 'Documents', icon: <Description />, path: '/documents' },
    { text: 'Notifications', icon: <Notifications />, path: '/notifications' },
  ]

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  return (
    <Box sx={{ display: 'flex' }}>
      <AppBar position="fixed" sx={{ zIndex: (theme) => theme.zIndex.drawer + 1 }}>
        <Toolbar>
          <Typography variant="h6" sx={{ flexGrow: 1 }}>ConsultPM</Typography>
          <IconButton onClick={(e) => setAnchorEl(e.currentTarget)}>
            <Avatar sx={{ bgcolor: 'secondary.main' }}>{user?.firstName?.[0]}</Avatar>
          </IconButton>
          <Menu anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={() => setAnchorEl(null)}>
            <MenuItem onClick={handleLogout}><ExitToApp sx={{ mr: 1 }} /> Logout</MenuItem>
          </Menu>
        </Toolbar>
      </AppBar>
      <Drawer variant="permanent" sx={{ width: drawerWidth, '& .MuiDrawer-paper': { width: drawerWidth, boxSizing: 'border-box' } }}>
        <Toolbar />
        <List>
          {menuItems.map((item) => (
            <ListItemButton key={item.text} onClick={() => navigate(item.path)}>
              <ListItemIcon>{item.icon}</ListItemIcon>
              <ListItemText primary={item.text} />
            </ListItemButton>
          ))}
        </List>
      </Drawer>
      <Box component="main" sx={{ flexGrow: 1, p: 3 }}>
        <Toolbar />
        <Outlet />
      </Box>
    </Box>
  )
}
EOF

echo "All files created successfully!"
