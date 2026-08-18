18070f330  mov [rsp+8],rbx
18070f335  push rdi
18070f336  sub rsp,0x20
18070f33a  cmp byte [rel 0x183F9851B],0
18070f341  jne near 0x000000018070F426
18070f347  lea rcx,[rel 0x183DA0088]
18070f34e  call 0x0000000180383950
18070f353  lea rcx,[rel 0x183DA0590]
18070f35a  call 0x0000000180383950
18070f35f  lea rcx,[rel 0x183D1D540]
18070f366  call 0x0000000180383950
18070f36b  lea rcx,[rel 0x183D8F4E0]
18070f372  call 0x0000000180383950
18070f377  lea rcx,[rel 0x183D7E848]
18070f37e  call 0x0000000180383950
18070f383  lea rcx,[rel 0x183D18030]
18070f38a  call 0x0000000180383950
18070f38f  lea rcx,[rel 0x183D17E38]
18070f396  call 0x0000000180383950
18070f39b  lea rcx,[rel 0x183D31A88]
18070f3a2  call 0x0000000180383950
18070f3a7  lea rcx,[rel 0x183D17A48]
18070f3ae  call 0x0000000180383950
18070f3b3  lea rcx,[rel 0x183DB52C8]
18070f3ba  call 0x0000000180383950
18070f3bf  lea rcx,[rel 0x183DBE600]
18070f3c6  call 0x0000000180383950
18070f3cb  lea rcx,[rel 0x183D17F30]
18070f3d2  call 0x0000000180383950
18070f3d7  lea rcx,[rel 0x183D17C40]
18070f3de  call 0x0000000180383950
18070f3e3  lea rcx,[rel 0x183DB3CC8]
18070f3ea  call 0x0000000180383950
18070f3ef  lea rcx,[rel 0x183D17B40]
18070f3f6  call 0x0000000180383950
18070f3fb  lea rcx,[rel 0x183DA28C8]
18070f402  call 0x0000000180383950
18070f407  lea rcx,[rel 0x183D17D38]
18070f40e  call 0x0000000180383950
18070f413  lea rcx,[rel 0x183D19B20]
18070f41a  call 0x0000000180383950
18070f41f  mov byte [rel 0x183F9851B],1
18070f426  mov rcx,[rel 0x183D1D540]
18070f42d  call 0x00000001802EFC90
18070f432  mov rdx,[rel 0x183DA0088]
18070f439  mov rcx,rax
18070f43c  mov rdi,rax
18070f43f  call 0x0000000181A465E0
18070f444  mov rcx,[rel 0x183D8F4E0]
18070f44b  call 0x00000001802EFC90
18070f450  xor edx,edx
18070f452  mov rcx,rax
18070f455  mov rbx,rax
18070f458  call 0x00000001803E4CA0
18070f45d  test rbx,rbx
18070f460  je near 0x000000018070F818
18070f466  mov dword [rbx+0x10],1
18070f46d  lea rcx,[rbx+0x18]
18070f471  mov rdx,[rel 0x183D7E848]
18070f478  mov [rbx+0x18],rdx
18070f47c  call 0x0000000180382CD0
18070f481  mov dword [rbx+0x20],0x14
18070f488  lea rcx,[rbx+0x38]
18070f48c  mov dword [rbx+0x24],0x19
18070f493  mov dword [rbx+0x28],0x12
18070f49a  mov dword [rbx+0x2C],2
18070f4a1  mov dword [rbx+0x30],1
18070f4a8  mov rdx,[rel 0x183D17A48]
18070f4af  mov [rbx+0x38],rdx
18070f4b3  call 0x0000000180382CD0
18070f4b8  test rdi,rdi
18070f4bb  je near 0x000000018070F818
18070f4c1  mov r9,[rel 0x183DA0590]
18070f4c8  mov r8,rbx
18070f4cb  mov edx,1
18070f4d0  mov rcx,rdi
18070f4d3  call 0x0000000181A5A8B0
18070f4d8  mov rcx,[rel 0x183D8F4E0]
18070f4df  call 0x00000001802EFC90
18070f4e4  xor edx,edx
18070f4e6  mov rcx,rax
18070f4e9  mov rbx,rax
18070f4ec  call 0x00000001803E4CA0
18070f4f1  test rbx,rbx
18070f4f4  je near 0x000000018070F818
18070f4fa  mov dword [rbx+0x10],2
18070f501  lea rcx,[rbx+0x18]
18070f505  mov rdx,[rel 0x183DB52C8]
18070f50c  mov [rbx+0x18],rdx
18070f510  call 0x0000000180382CD0
18070f515  mov dword [rbx+0x20],0x4F
18070f51c  lea rcx,[rbx+0x38]
18070f520  mov dword [rbx+0x24],0x62
18070f527  mov dword [rbx+0x28],0x18
18070f52e  mov qword [rbx+0x2C],1
18070f536  mov rdx,[rel 0x183D17B40]
18070f53d  mov [rbx+0x38],rdx
18070f541  call 0x0000000180382CD0
18070f546  mov r9,[rel 0x183DA0590]
18070f54d  mov r8,rbx
18070f550  mov edx,2
18070f555  mov rcx,rdi
18070f558  call 0x0000000181A5A8B0
18070f55d  mov rcx,[rel 0x183D8F4E0]
18070f564  call 0x00000001802EFC90
18070f569  xor edx,edx
18070f56b  mov rcx,rax
18070f56e  mov rbx,rax
18070f571  call 0x00000001803E4CA0
18070f576  test rbx,rbx
18070f579  je near 0x000000018070F818
18070f57f  mov dword [rbx+0x10],3
18070f586  lea rcx,[rbx+0x18]
18070f58a  mov rdx,[rel 0x183DA28C8]
18070f591  mov [rbx+0x18],rdx
18070f595  call 0x0000000180382CD0
18070f59a  mov dword [rbx+0x20],0x4F
18070f5a1  lea rcx,[rbx+0x38]
18070f5a5  mov dword [rbx+0x24],0x62
18070f5ac  mov dword [rbx+0x28],0x14
18070f5b3  mov qword [rbx+0x2C],1
18070f5bb  mov rdx,[rel 0x183D17C40]
18070f5c2  mov [rbx+0x38],rdx
18070f5c6  call 0x0000000180382CD0
18070f5cb  mov r9,[rel 0x183DA0590]
18070f5d2  mov r8,rbx
18070f5d5  mov edx,3
18070f5da  mov rcx,rdi
18070f5dd  call 0x0000000181A5A8B0
18070f5e2  mov rcx,[rel 0x183D8F4E0]
18070f5e9  call 0x00000001802EFC90
18070f5ee  xor edx,edx
18070f5f0  mov rcx,rax
18070f5f3  mov rbx,rax
18070f5f6  call 0x00000001803E4CA0
18070f5fb  test rbx,rbx
18070f5fe  je near 0x000000018070F818
18070f604  mov dword [rbx+0x10],4
18070f60b  lea rcx,[rbx+0x18]
18070f60f  mov rdx,[rel 0x183D31A88]
18070f616  mov [rbx+0x18],rdx
18070f61a  call 0x0000000180382CD0
18070f61f  mov dword [rbx+0x20],0x14
18070f626  lea rcx,[rbx+0x38]
18070f62a  mov dword [rbx+0x24],0x19
18070f631  mov dword [rbx+0x28],0x14
18070f638  mov dword [rbx+0x2C],1
18070f63f  mov dword [rbx+0x30],2
18070f646  mov rdx,[rel 0x183D17D38]
18070f64d  mov [rbx+0x38],rdx
18070f651  call 0x0000000180382CD0
18070f656  mov r9,[rel 0x183DA0590]
18070f65d  mov r8,rbx
18070f660  mov edx,4
18070f665  mov rcx,rdi
18070f668  call 0x0000000181A5A8B0
18070f66d  mov rcx,[rel 0x183D8F4E0]
18070f674  call 0x00000001802EFC90
18070f679  xor edx,edx
18070f67b  mov rcx,rax
18070f67e  mov rbx,rax
18070f681  call 0x00000001803E4CA0
18070f686  test rbx,rbx
18070f689  je near 0x000000018070F818
18070f68f  mov dword [rbx+0x10],5
18070f696  lea rcx,[rbx+0x18]
18070f69a  mov rdx,[rel 0x183DBE600]
18070f6a1  mov [rbx+0x18],rdx
18070f6a5  call 0x0000000180382CD0
18070f6aa  mov dword [rbx+0x20],0x16
18070f6b1  lea rcx,[rbx+0x38]
18070f6b5  mov dword [rbx+0x24],0x1B
18070f6bc  mov dword [rbx+0x28],0x1A
18070f6c3  mov dword [rbx+0x2C],1
18070f6ca  mov dword [rbx+0x30],3
18070f6d1  mov rdx,[rel 0x183D17E38]
18070f6d8  mov [rbx+0x38],rdx
18070f6dc  call 0x0000000180382CD0
18070f6e1  mov r9,[rel 0x183DA0590]
18070f6e8  mov r8,rbx
18070f6eb  mov edx,5
18070f6f0  mov rcx,rdi
18070f6f3  call 0x0000000181A5A8B0
18070f6f8  mov rcx,[rel 0x183D8F4E0]
18070f6ff  call 0x00000001802EFC90
18070f704  xor edx,edx
18070f706  mov rcx,rax
18070f709  mov rbx,rax
18070f70c  call 0x00000001803E4CA0
18070f711  test rbx,rbx
18070f714  je near 0x000000018070F818
18070f71a  mov dword [rbx+0x10],6
18070f721  lea rcx,[rbx+0x18]
18070f725  mov rdx,[rel 0x183D19B20]
18070f72c  mov [rbx+0x18],rdx
18070f730  call 0x0000000180382CD0
18070f735  mov dword [rbx+0x20],0xB
18070f73c  lea rcx,[rbx+0x38]
18070f740  mov dword [rbx+0x24],0xE
18070f747  mov dword [rbx+0x28],0x12
18070f74e  mov dword [rbx+0x2C],1
18070f755  mov dword [rbx+0x30],4
18070f75c  mov rdx,[rel 0x183D17F30]
18070f763  mov [rbx+0x38],rdx
18070f767  call 0x0000000180382CD0
18070f76c  mov r9,[rel 0x183DA0590]
18070f773  mov r8,rbx
18070f776  mov edx,6
18070f77b  mov rcx,rdi
18070f77e  call 0x0000000181A5A8B0
18070f783  mov rcx,[rel 0x183D8F4E0]
18070f78a  call 0x00000001802EFC90
18070f78f  xor edx,edx
18070f791  mov rcx,rax
18070f794  mov rbx,rax
18070f797  call 0x00000001803E4CA0
18070f79c  test rbx,rbx
18070f79f  je short 0x000000018070F818
18070f7a1  mov dword [rbx+0x10],7
18070f7a8  lea rcx,[rbx+0x18]
18070f7ac  mov rdx,[rel 0x183DB3CC8]
18070f7b3  mov [rbx+0x18],rdx
18070f7b7  call 0x0000000180382CD0
18070f7bc  mov dword [rbx+0x20],9
18070f7c3  lea rcx,[rbx+0x38]
18070f7c7  mov dword [rbx+0x24],0xB
18070f7ce  mov dword [rbx+0x28],0x10
18070f7d5  mov dword [rbx+0x2C],1
18070f7dc  mov dword [rbx+0x30],5
18070f7e3  mov rdx,[rel 0x183D18030]
18070f7ea  mov [rbx+0x38],rdx
18070f7ee  call 0x0000000180382CD0
18070f7f3  mov r9,[rel 0x183DA0590]
18070f7fa  mov r8,rbx
18070f7fd  mov edx,7
18070f802  mov rcx,rdi
18070f805  call 0x0000000181A5A8B0
18070f80a  mov rbx,[rsp+0x30]
18070f80f  mov rax,rdi
18070f812  add rsp,0x20
18070f816  pop rdi
18070f817  ret
18070f818  call 0x0000000180383BB0
18070f81d  int3
18070f81e  int3
18070f81f  int3