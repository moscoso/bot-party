"""A late-night diner for the public cooking metaphor."""
import math

def build(rig, left, right):
    block, ball, pivot = rig["block"], rig["joint"], rig["pivot"]
    surface, steel = rig["surface"], rig["steel"]
    enamel = surface("Celadon", (.018,.17,.16),.18)
    tile = surface("Bottle green", (.015,.084,.091),.2)
    maple = surface("Butcher block",(.46,.17,.064),.12)
    cotton = surface("Flour",(.97,.84,.61))
    lamp = surface("Warm light",(1,.57,.16),0,3)
    scarlet = surface("Tomato",(.93,.017,.009),.12,.21)
    green = surface("Leaves",(.074,.43,.031),.12)
    block((0,-1.6,0),(9,4,.05),maple)
    block((0,1.8,1),(10,.28,6),tile)
    for row in range(7):
        for col in range(-5,6):
            block((col*.65+.325*(row%2),1.6,row*.33),(.635,.12,.316),enamel,.02)
    for height in (.63,2.26):
        block((0,1.16,height),(8,.68,.08),steel)
        block((0,.854,height-.06),(8,.03,.027),lamp)
    for i in range(-7,8):
        x=i*.42
        h=.35+.13*math.cos(i*4)
        block((x,1.16,.67+h/2),(.31,.32,h),[maple,cotton,scarlet][i%3],.075)
        block((x,1.16,.68+h),(.305,.31,.066),steel)
        block((x,.99,.81),(.18,.012,.09),cotton,.008)
    for seat in (left,right):
        block((0,0,.49),(.85,.72,.27),cotton,.09,seat.head)
        if seat is left:
            for n in (-1,0,1):
                ball((n*.3,0,.68-.055*abs(n)),.31,cotton,seat.head).scale=(.92,1.22,.91)
        else:
            block((0,0,.66),(1.11,.9,.19),cotton,.086,seat.head)
        for side in (-1,1):
            block((side*.24,-.268,.47),(.088,.065,.51),cotton,.018,seat.body)
        block((0,-.295,.31),(.59,.06,.36),cotton,.04,seat.body)
    fruit=[]
    for i in range(3):
        stem=pivot((0,0,0))
        ball((0,0,0),.163,scarlet,stem).scale.z=.91
        for j in range(3):
            block((0,0,.146),(.216,.05,.027),green,.013,stem).rotation_euler.z=j*math.pi/3
        block((0,0,.176),(.031,.035,.08),green,.01,stem)
        fruit.append(stem)
    def place(positions):
        for obj,position in zip(fruit,positions):
            obj.location=position
    return place
