import { useQuery } from '@tanstack/react-query'
import { Box, Grid, Card, CardContent, Typography, Chip, LinearProgress, Alert } from '@mui/material'
import { TrendingUp, Assignment, Description, CheckCircle } from '@mui/icons-material'
import api from '../api/client'

export default function DashboardPage() {
  const { data: projects, isLoading } = useQuery({
    queryKey: ['projects'],
    queryFn: async () => {
      const res = await api.get('/projects')
      return res.data.data
    },
  })

  if (isLoading) return <LinearProgress />

  const healthColors = { green: 'success', yellow: 'warning', red: 'error' } as const
  const red = projects?.filter((p: any) => p.healthStatus === 'red').length || 0
  const yellow = projects?.filter((p: any) => p.healthStatus === 'yellow').length || 0
  const green = projects?.filter((p: any) => p.healthStatus === 'green').length || 0

  const StatCard = ({ title, value, icon, color }: any) => (
    <Card>
      <CardContent>
        <Box display="flex" justifyContent="space-between" alignItems="center">
          <Box>
            <Typography color="textSecondary" gutterBottom>{title}</Typography>
            <Typography variant="h3" fontWeight="bold">{value}</Typography>
          </Box>
          <Box sx={{ bgcolor: `${color}.light`, p: 2, borderRadius: 2 }}>{icon}</Box>
        </Box>
      </CardContent>
    </Card>
  )

  return (
    <Box>
      <Typography variant="h4" fontWeight="bold" mb={3}>Dashboard</Typography>
      
      <Grid container spacing={3}>
        <Grid item xs={12} md={3}>
          <StatCard title="Total Projects" value={projects?.length || 0} icon={<TrendingUp />} color="primary" />
        </Grid>
        <Grid item xs={12} md={3}>
          <StatCard title="Active Tasks" value="--" icon={<Assignment />} color="info" />
        </Grid>
        <Grid item xs={12} md={3}>
          <StatCard title="Documents" value="--" icon={<Description />} color="warning" />
        </Grid>
        <Grid item xs={12} md={3}>
          <StatCard title="Completed" value="--" icon={<CheckCircle />} color="success" />
        </Grid>

        <Grid item xs={12}>
          <Card>
            <CardContent>
              <Typography variant="h6" mb={2}>Project Health Overview</Typography>
              <Box display="flex" gap={2} mb={2}>
                <Chip label={`${green} Green`} color="success" />
                <Chip label={`${yellow} Yellow`} color="warning" />
                <Chip label={`${red} Red`} color="error" />
              </Box>
              {red > 0 && <Alert severity="error" sx={{ mt: 2 }}>
                {red} project{red > 1 ? 's' : ''} need immediate attention
              </Alert>}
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
                    <Box>
                      <Typography variant="body1" fontWeight="medium">{project.name}</Typography>
                      <Typography variant="body2" color="textSecondary">{project.client?.name}</Typography>
                    </Box>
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
